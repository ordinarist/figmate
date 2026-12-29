import assert from "node:assert/strict";
import { test } from "node:test";
import { compileFigmaCode } from "../src/bridge/tools.ts";
import { helpers } from "../src/plugin/build.ts";
import { fileId, kindOf, layerRef, searchLayers, topFrames, walk } from "../src/plugin/layers.ts";
import { setDirection } from "../src/plugin/layout.ts";
import { markdown } from "../src/plugin/markdown.ts";
import { freeX, runTool } from "../src/plugin/tools.ts";
import { FakeNode, installFigma } from "./fake-figma.ts";

const sizing = (n: any) => `${n.layoutSizingHorizontal} x ${n.layoutSizingVertical}`;

test("setting layoutMode directly swaps sizing (the bug we avoid)", () => {
  const { hero } = installFigma();
  hero.layoutMode = "VERTICAL";
  assert.equal(sizing(hero), "HUG x FIXED");
});

test("setDirection keeps sizing of the frame and its children, both ways", () => {
  const { hero } = installFigma();
  for (const mode of ["VERTICAL", "HORIZONTAL"] as const) {
    setDirection(hero, mode);
    assert.equal(hero.layoutMode, mode);
    assert.equal(sizing(hero), "FIXED x HUG");
    assert.equal(hero.width, 1440);
    for (const c of hero.children) assert.equal(sizing(c), "FILL x HUG");
  }
});

test("clone_frame leaves the original alone and avoids neighbours", async () => {
  const { figma, hero, page } = installFigma();
  const before = JSON.stringify([hero.x, hero.width, hero.children.length]);
  const r: any = await runTool("clone_frame", { id: hero.id, name: "Hero / Mobile" });
  assert.equal(r.ok, true, r.error);
  const copy: any = await figma.getNodeByIdAsync(r.value.id);
  assert.equal(copy.name, "Hero / Mobile");
  assert.equal(copy.x, 1540);
  assert.equal(page.children.length, 2);
  assert.equal(JSON.stringify([hero.x, hero.width, hero.children.length]), before);
  assert.equal(freeX({ x: 0, y: 0, width: 100, height: 100 }, [{ x: 150, y: 0, width: 100, height: 100 }]), 350);
});

test("run_figma_code runs modern syntax, reads state back and reports errors", async () => {
  const { hero } = installFigma();
  const run = async (code: string, check_ids: string[] = []) => runTool("run_figma_code", { code: await compileFigmaCode(code), check_ids }) as any;
  const r = await run(`const n = await figma.getNodeByIdAsync("${hero.id}"); n.itemSpacing = 24; return { gap: n?.itemSpacing ?? 0, ...{ a: 1 } };`, [hero.id, "9:9"]);
  assert.deepEqual(r.value.returned, { gap: 24, a: 1 });
  assert.equal(r.value.after[0].layout.gap, 24);
  assert.equal(r.value.after[1].missing, true);
  assert.match((await run(`throw new Error("boom")`)).error, /boom/);
  await assert.rejects(compileFigmaCode("const = 1"));
  assert.equal((await runTool("constructor", {})).ok, false);
});

test("read_node stops at the depth it was given", async () => {
  const { hero } = installFigma();
  const r: any = await runTool("read_node", { id: hero.id, depth: 0 });
  assert.equal(r.value.childCount, 2);
  assert.equal(r.value.sizing, "FIXED x HUG");
});

test("markdown escapes HTML", () => {
  assert.equal(markdown("**a** <img src=x onerror=1>"), "<p><b>a</b> &lt;img src=x onerror=1&gt;</p>");
  assert.equal(markdown("- a\n- b"), "<ul><li>a</li><li>b</li></ul>");
});

test("each layer gets a kind people recognise", () => {
  const image = [{ type: "IMAGE", scaleMode: "FILL" }];
  const kinds: Array<[string, any[], string]> = [
    ["FRAME", image, "frame"], ["SECTION", [], "section"], ["COMPONENT", [], "component"], ["COMPONENT_SET", [], "component"], ["INSTANCE", [], "instance"],
    ["GROUP", [], "group"], ["TEXT", [], "text"], ["RECTANGLE", image, "image"], ["RECTANGLE", [{ ...image[0], visible: false }], "shape"], ["VECTOR", [], "shape"],
  ];
  for (const [type, fills, kind] of kinds) assert.equal(kindOf(new FakeNode(type, "x", { fills })), kind, type);
});

test("a layer says whether it is a whole frame or a part of one", () => {
  const { hero } = installFigma();
  const group = new FakeNode("GROUP", "Nhóm");
  const title = new FakeNode("TEXT", "Tiêu đề");
  hero.appendChild(group);
  group.appendChild(title);
  assert.deepEqual([layerRef(hero).top, layerRef(hero).parentName], [true, undefined]);
  assert.deepEqual([layerRef(title).top, layerRef(title).parentName, layerRef(title).kind], [undefined, "Hero", "text"]);
});

test("search ignores Vietnamese marks and puts whole frames first", async () => {
  const { page, hero } = installFigma();
  hero.appendChild(new FakeNode("TEXT", "Tiêu đề"));
  for (let i = 0; i < 12; i++) hero.appendChild(new FakeNode("TEXT", `Đoạn ${i}`));
  page.appendChild(new FakeNode("FRAME", "Trang có tiêu đề"));
  assert.deepEqual((await searchLayers(page, "tieu de")).map((n) => n.name), ["Trang có tiêu đề", "Tiêu đề"]);
  assert.equal((await searchLayers(page, "doan")).length, 8);
  assert.equal((await searchLayers(page, ""))[0]!.name, "Hero");
});

test("searching a huge page never blocks Figma for long, and can be dropped", async () => {
  const { page } = installFigma();
  for (let i = 0; i < 100; i++) {
    const f = new FakeNode("FRAME", `Frame ${i}`);
    f.parent = page;
    page.children.push(f);
    for (let j = 0; j < 1000; j++) { const t = new FakeNode("TEXT", `Lớp ${j}`); t.parent = f; f.children.push(t); }
  }
  let last = performance.now(), longest = 0;
  const beat = setInterval(() => { const now = performance.now(); longest = Math.max(longest, now - last); last = now; }, 0);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal((await searchLayers(page, "khong co ten nay")).length, 0);
  clearInterval(beat);
  assert.ok(longest < 60, `blocked for ${Math.round(longest)} ms`);
  let seen = 0;
  const slow = () => { seen++; const t = Date.now(); while (Date.now() - t < 2); return false; };
  assert.equal((await walk(page, slow, { max: 9, ms: 60_000, dropped: () => true })).complete, false);
  assert.ok(seen <= 64, String(seen));
});

test("a chat picture replaces the picture in a layer and keeps its overlay", async () => {
  const { figma, hero } = installFigma();
  Object.assign(figma, { base64Decode: (s: string) => Buffer.from(s, "base64"), createImage: (b: Uint8Array) => ({ hash: `h${b.length}`, getSizeAsync: async () => ({ width: 1200, height: 800 }) }) });
  const overlay = { type: "SOLID", color: { r: 0, g: 0, b: 0 }, opacity: 0.4 };
  const photo: any = new FakeNode("RECTANGLE", "Photo", { fills: [{ type: "IMAGE", imageHash: "old", scaleMode: "FILL" }, overlay] });
  const box: any = new FakeNode("RECTANGLE", "Placeholder", { fills: [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }] });
  hero.appendChild(photo);
  hero.appendChild(box);
  const r: any = await runTool("place_image", { data: "YWJj", layer_id: photo.id });
  assert.deepEqual([r.value.imageHash, r.value.width, r.value.height], ["h3", 1200, 800]);
  assert.deepEqual(photo.fills, [{ type: "IMAGE", imageHash: "h3", scaleMode: "FILL" }, overlay]);
  await runTool("place_image", { data: "YWJj", layer_id: box.id, scale_mode: "FIT" });
  assert.deepEqual(box.fills, [{ type: "IMAGE", imageHash: "h3", scaleMode: "FIT" }]);
  assert.equal(((await runTool("place_image", { data: "YWJj" })) as any).value.imageHash, "h3");
});

test("the file keeps one id", () => {
  installFigma();
  const id = fileId();
  assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(fileId(), id);
  (globalThis as any).figma.root.setPluginData("fileId", ""); // the user undid past the moment it was written
  assert.equal(fileId(), id);
  assert.equal((globalThis as any).figma.root.getPluginData("fileId"), id);
});

test("cloneOf finds the copy of an original layer", async () => {
  const { figma, hero, page } = installFigma();
  const before = new Set(topFrames(page).map((n) => n.id));
  const r: any = await runTool("clone_frame", { id: hero.id, name: "Mobile" });
  const copy: any = await figma.getNodeByIdAsync(r.value.id);
  assert.equal((await helpers.cloneOf(hero.children[1]!.id) as any).id, copy.children[1].id);
  await assert.rejects(helpers.cloneOf("9:9"), /clone_frame/);
  assert.deepEqual(topFrames(page).filter((n) => !before.has(n.id)).map((n) => n.name), ["Mobile"]);
});

test("helpers build a frame, fill a text and place a layer", async () => {
  const { page } = installFigma();
  const outer: any = helpers.frame("Section", "VERTICAL", { gap: 8 });
  const f: any = helpers.frame("A", "VERTICAL", { parent: outer, gap: 24, padding: 16, fillWidth: true });
  assert.equal(sizing(f), "FILL x HUG");
  assert.deepEqual([f.itemSpacing, f.paddingTop, f.paddingRight, f.paddingBottom, f.paddingLeft, f.parent.name], [24, 16, 16, 16, 16, "Section"]);
  const t: any = new FakeNode("TEXT", "T", { characters: "abc", getRangeAllFontNames: () => [{ family: "Inter", style: "Regular" }] });
  await helpers.text(t, { parent: f, size: 28, fillWidth: true, align: "CENTER" });
  assert.deepEqual([t.parent.name, t.fontSize, t.textAutoResize, t.textAlignHorizontal, t.layoutSizingHorizontal], ["A", 28, "HEIGHT", "CENTER", "FILL"]);
  outer.x = 500;
  const bg: any = new FakeNode("RECTANGLE", "BG", { x: 33, y: 44 });
  page.appendChild(bg);
  helpers.place(f, bg, 5, 6, 0);
  assert.deepEqual([f.children[0].name, bg.layoutPositioning, bg.absoluteBoundingBox.x, bg.absoluteBoundingBox.y], ["BG", "ABSOLUTE", 505, 6]);
  helpers.place(page, bg, 70, 80);
  assert.deepEqual([bg.parent.type, bg.x, bg.y], ["PAGE", 70, 80]);
});
