import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { nodeOk, plist } from "../scripts/install.mjs";

const root = join(import.meta.dirname, "..");
const temp = () => mkdtempSync(join(tmpdir(), "fcr-"));

test("Node 22.18 or newer is required", () => {
  for (const [v, ok] of [["22.17.9", false], ["22.18.0", true], ["24.1.0", true], ["18.20.0", false]] as const) assert.equal(nodeOk(v), ok, v);
});

test("the autostart file is valid, even with odd characters in a path", () => {
  const file = join(temp(), "a.plist");
  writeFileSync(file, plist({ node: "/a & b/<node>", app: "/app", log: "/log" }));
  execFileSync("plutil", ["-lint", file]);
  const p = JSON.parse(execFileSync("plutil", ["-convert", "json", "-o", "-", file], { encoding: "utf8" }));
  assert.equal(p.Label, "local.figmate");
  assert.deepEqual(p.ProgramArguments, ["/a & b/<node>", "/app/src/bridge/main.ts"]);
  assert.deepEqual([p.RunAtLoad, p.KeepAlive, p.ThrottleInterval], [true, { SuccessfulExit: false }, 10]);
});

test("a dry run lists the steps and touches nothing", () => {
  const home = temp();
  const out = execFileSync("bash", [join(root, "install.sh"), "--dry-run"], { env: { ...process.env, HOME: home }, encoding: "utf8" });
  assert.match(out, /npm ci --ignore-scripts/);
  assert.match(out, /local\.figmate/);
  assert.deepEqual(readdirSync(home), []);
});

test("an old Node earlier in the PATH does not hide a new one", () => {
  const dir = temp();
  writeFileSync(join(dir, "node"), "#!/bin/bash\nexit 1\n", { mode: 0o755 });
  const out = execFileSync("bash", [join(root, "install.sh"), "--dry-run"], { env: { ...process.env, HOME: dir, PATH: `${dir}:${join(process.execPath, "..")}:/usr/bin:/bin` }, encoding: "utf8" });
  assert.match(out, /local\.figmate/);
});

test("removing keeps the chats and the secret", () => {
  const home = temp();
  const dir = join(home, ".figmate");
  mkdirSync(join(dir, "app"), { recursive: true });
  mkdirSync(join(dir, "chats"));
  writeFileSync(join(dir, "token"), "x");
  const out = execFileSync(process.execPath, [join(root, "scripts/install.mjs"), "--remove"], { env: { ...process.env, HOME: home, FIGMATE_FILES_ONLY: "1" }, encoding: "utf8" });
  assert.deepEqual(readdirSync(dir).sort(), ["chats", "token"]);
  assert.match(out, /chats/);
});

test("the package comes from the tag and leaves private folders out", () => {
  const repo = temp();
  const git = (...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: repo, encoding: "utf8", stdio: "pipe" });
  mkdirSync(join(repo, "scripts"));
  cpSync(join(root, "scripts/pack.mjs"), join(repo, "scripts/pack.mjs"));
  writeFileSync(join(repo, "package.json"), '{"version":"1.2.3","type":"module"}');
  writeFileSync(join(repo, ".gitignore"), "dist/\ntmp/\nrelease/\n");
  for (const d of ["dist", "tmp"]) { mkdirSync(join(repo, d)); writeFileSync(join(repo, d, "secret"), "x"); }
  git("init", "-q");
  git("add", "-A");
  git("commit", "-qm", "x");
  const pack = () => execFileSync(process.execPath, ["scripts/pack.mjs"], { cwd: repo, encoding: "utf8", stdio: "pipe" });
  assert.throws(pack, /v1\.2\.3/);
  git("tag", "v1.2.3");
  pack();
  const zip = join(repo, "release/figmate-1.2.3.zip");
  assert.ok(existsSync(zip));
  const names = execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" });
  assert.match(names, /figmate-1\.2\.3\/package\.json/);
  assert.doesNotMatch(names, /secret/);
});

test("the build runs through a symlinked path too", () => {
  const dir = temp();
  for (const d of ["scripts", "src", "package.json"]) cpSync(join(root, d), join(dir, "real", d), { recursive: true });
  symlinkSync(join(root, "node_modules"), join(dir, "real", "node_modules"));
  symlinkSync(join(dir, "real"), join(dir, "link"));
  execFileSync(process.execPath, [join(dir, "link", "scripts/build.mjs")], { env: { ...process.env, HOME: dir }, stdio: "pipe" });
  assert.deepEqual(readdirSync(join(dir, "real", "dist")).sort(), ["code.js", "manifest.json", "ui.html"]);
});
