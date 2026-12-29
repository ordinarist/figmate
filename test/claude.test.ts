import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { claudePath, parseStatus } from "../src/bridge/claude.ts";

test("login status keeps the plan and drops personal details", () => {
  assert.deepEqual(parseStatus('{"loggedIn":true,"authMethod":"claude.ai","subscriptionType":"max","email":"a@b.c"}'), { login: "ok", plan: "max" });
  assert.deepEqual(parseStatus('{"loggedIn":false,"authMethod":"none"}'), { login: "none" });
  assert.deepEqual(parseStatus('{"loggedIn":true,"authMethod":"api_key"}'), { login: "api_key" });
  for (const bad of ["oops", "", "null"]) assert.deepEqual(parseStatus(bad), { login: "error" });
});

test("the Claude Code that comes with the SDK is found", () => {
  assert.ok(existsSync(claudePath()), claudePath());
});
