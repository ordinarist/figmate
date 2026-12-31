import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { checkClaude, claudePlaces, findClaude, MIN_CLAUDE, parseStatus } from "../src/bridge/claude.ts";
import { explain } from "../src/bridge/turn.ts";
import { healthLine, problem } from "../src/plugin/ui/status.ts";

const temp = () => mkdtempSync(join(tmpdir(), "fcr-"));
/** A stand-in for Claude Code that answers the two questions Figmate asks. */
function fake(version: string, status = '{"loggedIn":true,"authMethod":"claude.ai","subscriptionType":"max"}') {
  const file = join(temp(), "claude");
  writeFileSync(file, `#!/bin/bash\nif [ "$1" = --version ]; then echo "${version}"; else echo '${status}'; fi\n`, { mode: 0o755 });
  return file;
}

test("login status keeps the plan and drops personal details", () => {
  assert.deepEqual(parseStatus('{"loggedIn":true,"authMethod":"claude.ai","subscriptionType":"max","email":"a@b.c"}'), { login: "ok", plan: "max" });
  assert.deepEqual(parseStatus('{"loggedIn":false,"authMethod":"none"}'), { login: "none" });
  assert.deepEqual(parseStatus('{"loggedIn":true,"authMethod":"api_key"}'), { login: "api_key" });
  for (const bad of ["oops", "", "null"]) assert.deepEqual(parseStatus(bad), { login: "error" });
});

test("the Claude Code of this computer is found, the usual places first", () => {
  const home = temp(), other = temp();
  const places = claudePlaces(home, `${other}:relative:`);
  assert.equal(places[0], join(home, ".local/bin/claude"));
  assert.equal(places.at(-1), join(other, "claude"), "relative and empty PATH entries are ignored");
  const mine = [places[0]!, places.at(-1)!];
  assert.equal(findClaude(mine), null);
  mkdirSync(mine[1]!); // a folder with that name is not a program
  assert.equal(findClaude(mine), null);
  mkdirSync(join(home, ".local/bin"), { recursive: true });
  writeFileSync(mine[0]!, "", { mode: 0o644 });
  assert.equal(findClaude(mine), null, "not executable");
  assert.equal(findClaude([mine[0]!, fake("x")])?.endsWith("claude"), true);
});

test("a missing or old Claude Code is told apart from a signed-out one", async () => {
  assert.deepEqual(await checkClaude(null), { login: "missing" });
  assert.deepEqual(await checkClaude(fake("2.1.9 (Claude Code)")), { login: "old", version: "2.1.9" });
  assert.deepEqual(await checkClaude(fake(`${MIN_CLAUDE} (Claude Code)`)), { login: "ok", plan: "max", version: MIN_CLAUDE });
  assert.deepEqual(await checkClaude(fake("99.0.0 (Claude Code)", '{"loggedIn":false}')), { login: "none", version: "99.0.0" });
  assert.deepEqual(await checkClaude(fake("oops")), { login: "error" });
});

test("the plugin stops and says what to do when Claude Code is missing or old", () => {
  const at = (status: object) => ({ connected: true, waited: true, bridge: "1", plugin: "1", status }) as any;
  const missing = problem(at({ login: "missing" }))!;
  assert.match(missing.title, /not installed/);
  assert.match(missing.command!, /https:\/\/claude\.ai\/install\.sh/);
  const old = problem(at({ login: "old", version: "2.1.9" }))!;
  assert.match(old.title, /2\.1\.9.*too old/);
  assert.equal(old.command, "claude update");
  assert.equal(healthLine(at({ login: "ok", plan: "max", version: "2.1.400" })), "Connected · Max plan");
  assert.match(explain(new Error("CLAUDE_MISSING")), /not installed/);
});
