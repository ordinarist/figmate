import assert from "node:assert/strict";
import { test } from "node:test";
import type { NodeRef } from "../src/shared/protocol.ts";
import { afterConnect } from "../src/plugin/ui/update.ts";
import { chipText, contextNodes, fitSize, insert, keyAction, summarize, trigger, uniqueLabel, usedLine, usedTokens } from "../src/plugin/ui/text.ts";

const node = (id: string, more: Partial<NodeRef> = {}): NodeRef => ({ id, name: id, type: "FRAME", kind: "frame", ...more });
const at = (value: string) => trigger(value, value.length);

test("a menu opens only where a name can start", () => {
  assert.equal(at("a@b.com"), null);
  assert.deepEqual(at("sửa @Tiêu"), { char: "@", query: "Tiêu", start: 4 });
  assert.deepEqual(at("sửa @Trang chủ"), { char: "@", query: "Trang chủ", start: 4 });
  assert.deepEqual(at("x\n@A"), { char: "@", query: "A", start: 2 });
  assert.deepEqual(at("màu {Color/Pri"), { char: "{", query: "Color/Pri", start: 4 });
  assert.equal(at("màu {Primary} cho"), null);
  assert.equal(at("sửa /m"), null);
  assert.deepEqual(at("/m"), { char: "/", query: "m", start: 0 });
  assert.equal(at("/mobile cho"), null);
  assert.equal(at("@A\nxin chào"), null);
  assert.deepEqual(trigger("@Hero đẹp", 3), { char: "@", query: "He", start: 0 });
});

test("a chosen name replaces what was typed and adds one space", () => {
  assert.deepEqual(insert("sửa @Ti", 4, 7, "@Tiêu đề"), { value: "sửa @Tiêu đề ", caret: 13 });
  assert.deepEqual(insert("sửa @Ti nhé", 4, 7, "@A"), { value: "sửa @A nhé", caret: 7 });
});

test("repeated names get a number", () => {
  assert.equal(uniqueLabel("Nút", []), "Nút");
  assert.equal(uniqueLabel("Nút", ["Nút"]), "Nút (2)");
  assert.equal(uniqueLabel("Nút", ["Nút", "Nút (2)"]), "Nút (3)");
});

test("layers are described in the user's words", () => {
  const many = [...Array(8).keys()].map((i) => node(`t${i}`, { kind: "text" })).concat([...Array(4).keys()].map((i) => node(`i${i}`, { kind: "image" })));
  assert.equal(summarize(many), "12 layers: 8 Text, 4 Image");
  assert.equal(chipText(node("1", { name: "Trang chủ", top: true, width: 1920, height: 7202.4 })), "Trang chủ 1920×7202");
  assert.equal(chipText(node("1", { name: "Tiêu đề", parentName: "Hero", width: 10, height: 10 })), "Hero › Tiêu đề");
  assert.equal(chipText(node("1", { name: "Nút", label: "@Nút (2)", parentName: "Hero" })), "Hero › Nút (2)");
});

test("pinned layers come first and are not repeated", () => {
  const pinned = [node("a", { label: "@a" })];
  assert.deepEqual(contextNodes(pinned, [node("a"), node("b")]).map((n) => [n.id, n.label]), [["a", "@a"], ["b", undefined]]);
});

test("only tokens still named in the message are sent", () => {
  const t = (name: string) => ({ id: name, name, type: "variable" as const });
  assert.deepEqual(usedTokens("dùng {A/b} nhé", [t("A/b"), t("C")]).map((x) => x.name), ["A/b"]);
});

test("the line under an answer names the level and the cost", () => {
  assert.equal(usedLine({ auto: true, level: "deep", seconds: 42, toolCalls: 11 }), "Auto · Advanced (Opus) · 42s · 11 actions");
  assert.equal(usedLine({ auto: false, level: "basic", seconds: 231, toolCalls: 0 }), "Basic (Haiku) · 3m 51s");
});

test("Enter never sends or accepts while a Vietnamese word is being composed", () => {
  const key = (key: string, more = {}) => ({ key, shiftKey: false, isComposing: false, ...more });
  assert.equal(keyAction(key("Enter", { isComposing: true }), true), null);
  assert.equal(keyAction(key("Enter", { isComposing: true }), false), null);
  assert.equal(keyAction(key("Enter"), false), "send");
  assert.equal(keyAction(key("Enter"), true), "accept");
  assert.equal(keyAction(key("Tab"), true), "accept");
  assert.equal(keyAction(key("Tab"), false), null);
  assert.equal(keyAction(key("Enter", { shiftKey: true }), true), null);
  assert.equal(keyAction(key("Escape"), true), "close");
  assert.equal(keyAction(key("ArrowDown"), true), "down");
  assert.equal(keyAction(key("ArrowUp"), false), null);
});

test("images shrink to the longest side and never grow", () => {
  assert.deepEqual(fitSize(3136, 1568, 1568), { width: 1568, height: 784 });
  assert.deepEqual(fitSize(300, 200, 1568), { width: 300, height: 200 });
  assert.deepEqual(fitSize(10000, 2, 160), { width: 160, height: 1 });
});

test("after reconnecting, the update bar goes away, or says it did not work", () => {
  const u = (state: "available" | "installing") => ({ version: "0.3.1", state });
  assert.equal(afterConnect(u("installing"), "0.3.1"), null);
  assert.deepEqual(afterConnect(u("installing"), "0.3.0"), { version: "0.3.1", state: "failed" });
  assert.deepEqual(afterConnect(u("available"), "0.3.0"), u("available"));
  assert.equal(afterConnect(null, "0.3.0"), null);
});
