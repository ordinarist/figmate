import assert from "node:assert/strict";
import { test } from "node:test";
import { newer, updateChecker } from "../src/bridge/update.ts";

test("only a real, higher version counts as new", () => {
  for (const [tag, have, want] of [["v0.3.1", "0.3.0", "0.3.1"], ["v0.10.0", "0.9.9", "0.10.0"], ["v0.3.0", "0.3.0", null], ["v0.2.9", "0.3.0", null], ["v1.0.0-beta", "0.3.0", null], ["v1.0.0; rm -rf ~", "0.3.0", null], [undefined, "0.3.0", null]] as const) assert.equal(newer(tag, have), want, String(tag));
});

test("GitHub is asked at most once a day, or once a minute by hand; a failure is retried after an hour", async () => {
  let clock = 0, asked = 0, answer: () => Promise<unknown> = async () => "v0.3.1";
  const check = updateChecker("0.3.0", () => { asked++; return answer(); }, () => clock);
  const minute = 60_000, hour = 60 * minute;
  const found = { version: "0.3.1", failed: false };
  assert.deepEqual(await Promise.all([check(), check()]), [found, found]);
  assert.equal(asked, 1);
  clock += 23 * hour;
  await check();
  assert.equal(asked, 1);
  await check(true);
  await check(true);
  assert.equal(asked, 2);
  clock += 24 * hour;
  answer = async () => { throw new Error("offline"); };
  assert.deepEqual(await check(), { version: "0.3.1", failed: true }, "what was known stays known");
  assert.equal(asked, 3);
  clock += 59 * minute;
  await check();
  assert.equal(asked, 3);
  clock += 2 * minute;
  await check();
  assert.equal(asked, 4);
});
