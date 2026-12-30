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

test("markdown shows tables, links and layers, and nothing dangerous", () => {
  assert.equal(markdown("| A | B |\n|---|:-:|\n| **x** | 1 \\| 2 |\n| y |\nsau"), '<div class="table"><table><tr><th>A</th><th>B</th></tr><tr><td><b>x</b></td><td>1 | 2</td></tr><tr><td>y</td><td></td></tr></table></div><p>sau</p>');
  assert.equal(markdown("a | b"), "<p>a | b</p>");
  const link = (s: string) => /data-(url|node)="([^"]*)"/.exec(markdown(s))?.slice(1).join(" ");
  assert.equal(link("[web](https://a.vn/x?a=1&b=2)"), "url https://a.vn/x?a=1&amp;b=2");
  assert.equal(link("xem https://a.vn/x."), "url https://a.vn/x");
  assert.equal(link("**[Hero](layer:I12:3;4:5)**"), "node I12:3;4:5");
  assert.match(markdown("![Hero](layer:1:2)"), /class="preview" data-node="1:2"/);
  assert.match(markdown("![x](https://a.vn/a.png)"), /data-url="https:\/\/a.vn\/a.png"/);
  assert.doesNotMatch(markdown("![x](https://a.vn/a.png)"), /<img/);
  for (const bad of ["[x](javascript:alert(1))", "[x](data:text/html,1)", '[x](https://a.vn/"onclick="1)', "[x](layer:1:2\"><img>)"]) assert.doesNotMatch(markdown(bad), /data-url="(?!https:\/\/a\.vn\/&quot;)|<img|"onclick="/, bad);
  assert.equal(link("`https://a.vn`"), undefined);
});

test("measuring finds hard-to-read text, small buttons and things cut off", async () => {
  const { page } = installFigma();
  const solid = (v: number, opacity = 1) => ({ type: "SOLID", color: { r: v, g: v, b: v }, opacity });
  const phone = new FakeNode("FRAME", "Phone", { width: 390, height: 800, fills: [solid(1)] });
  page.appendChild(phone);
  const text = (name: string, props: any, parent = phone) => { const t = new FakeNode("TEXT", name, { width: 100, height: 20, characters: name, fontSize: 16, fontWeight: 400, fills: [solid(0)], ...props }); parent.appendChild(t); return t; };
  text("Rõ", {});
  text("Nhạt", { y: 30, fills: [solid(0.7)] });
  text("Mờ", { y: 60, opacity: 0.3 });
  text("Ẩn", { y: 90, fills: [solid(0.9)], visible: false });
  text("Chữ lớn", { y: 120, fontSize: 32, fills: [solid(0.55)] }); // 3.4 is enough for large text
  phone.appendChild(new FakeNode("RECTANGLE", "Ảnh", { y: 200, width: 390, height: 100, fills: [{ type: "IMAGE" }] }));
  text("Trên ảnh", { y: 240, fills: [solid(1)] });
  phone.appendChild(new FakeNode("RECTANGLE", "Nền đen", { y: 400, width: 390, height: 100, fills: [solid(0)] }));
  text("Đen trên đen", { y: 440, fills: [solid(0.1)] });
  const button = new FakeNode("INSTANCE", "Nút Đặt lịch", { y: 600, width: 120, height: 32, fills: [solid(0)] });
  phone.appendChild(button);
  button.appendChild(new FakeNode("FRAME", "icon", { width: 16, height: 16 }));
  text("Nhỏ", { y: 650, fontSize: 10 });
  text("Tràn", { y: 700, x: 350 });
  const card = new FakeNode("FRAME", "Thẻ", { y: 740, width: 60, height: 20, clipsContent: true });
  phone.appendChild(card);
  text("Bị cắt", {}, card);
  const r: any = ((await runTool("measure", { id: phone.id })) as any).value;
  const names = (k: string) => r[k].map((n: any) => n.name);
  assert.deepEqual(names("low_contrast"), ["Nhạt", "Mờ", "Đen trên đen"]);
  assert.deepEqual([r.low_contrast[0].ratio, r.low_contrast[0].needed], [2.11, 4.5]);
  assert.deepEqual(names("text_on_picture"), ["Trên ảnh"]);
  assert.deepEqual(names("small_targets"), ["Nút Đặt lịch"]);
  assert.deepEqual(names("small_text"), ["Nhỏ"]);
  assert.deepEqual(names("sticks_out"), ["Tràn"]);
  assert.deepEqual(names("cut_text"), ["Bị cắt"]);
  phone.width = 1440;
  assert.deepEqual(((await runTool("measure", { id: phone.id })) as any).value.small_targets, []);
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
