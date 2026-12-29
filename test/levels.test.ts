import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveLevel } from "../src/bridge/levels.ts";

const never = () => new Promise<null>(() => {});

test("a level the user picked is used as is", async () => {
  let asked = false;
  assert.deepEqual(await resolveLevel("basic", "deep", async () => { asked = true; return "deep"; }), { level: "basic", auto: false });
  assert.equal(asked, false);
});

test("auto follows the picker but never goes down within a chat", async () => {
  assert.deepEqual(await resolveLevel("auto", null, async () => "basic"), { level: "basic", auto: true });
  assert.deepEqual(await resolveLevel("auto", "deep", async () => "basic"), { level: "deep", auto: true });
  assert.deepEqual(await resolveLevel("auto", "basic", async () => "deep"), { level: "deep", auto: true });
});

test("auto falls back to balanced when the picker fails, is silent or slow", async () => {
  for (const pick of [async () => { throw new Error("x"); }, async () => null, never]) {
    assert.equal((await resolveLevel("auto", null, pick, 20)).level, "balanced");
    assert.equal((await resolveLevel("auto", "deep", pick, 20)).level, "deep");
  }
});

test("nothing is asked when the chat is already at the top level", async () => {
  let asked = false;
  await resolveLevel("auto", "deep", async () => { asked = true; return "basic"; });
  assert.equal(asked, false);
});
