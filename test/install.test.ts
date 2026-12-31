import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { findNpm, nodeOk, plist, sameLibraries, servicePath, withoutClaude } from "../scripts/install.mjs";
import { changelogSection } from "../scripts/release.mjs";

const root = join(import.meta.dirname, "..");
const temp = () => mkdtempSync(join(tmpdir(), "fcr-"));

test("Node 22.18 or newer is required", () => {
  for (const [v, ok] of [["22.17.9", false], ["22.18.0", true], ["24.1.0", true], ["18.20.0", false]] as const) assert.equal(nodeOk(v), ok, v);
});

test("the autostart file is valid, even with odd characters in a path", () => {
  const file = join(temp(), "a.plist");
  writeFileSync(file, plist({ node: "/a & b/<node>", app: "/app", log: "/log", path: "/x & y:/bin" }));
  execFileSync("plutil", ["-lint", file]);
  const p = JSON.parse(execFileSync("plutil", ["-convert", "json", "-o", "-", file], { encoding: "utf8" }));
  assert.equal(p.Label, "local.figmate");
  assert.deepEqual(p.ProgramArguments, ["/a & b/<node>", "/app/src/bridge/main.ts"]);
  assert.equal(p.EnvironmentVariables.PATH, "/x & y:/bin");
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

test("an update keeps the libraries only if they are complete, the same, and made for this Mac", () => {
  const dir = (lock: object, installed = true, arch: string = process.arch) => {
    const d = temp();
    writeFileSync(join(d, "package-lock.json"), JSON.stringify(lock));
    const native = join(d, "node_modules/@esbuild", `${process.platform}-${arch}`);
    mkdirSync(native, { recursive: true });
    writeFileSync(join(native, "package.json"), "{}");
    if (installed) writeFileSync(join(d, "node_modules/.package-lock.json"), "{}");
    return d;
  };
  const lock = (version: string, ws = "8.0.0") => ({ name: "figmate", version, packages: { "": { version, dependencies: { ws } }, "node_modules/ws": { version: ws, integrity: `sha512-${ws}` } } });
  const next = dir(lock("2.0.0"));
  assert.equal(sameLibraries(dir(lock("1.0.0")), next), true);
  assert.equal(sameLibraries(dir(lock("1.0.0", "7.0.0")), next), false, "another library version");
  assert.equal(sameLibraries(dir(lock("1.0.0"), false), next), false, "installing them was cut short");
  assert.equal(sameLibraries(dir(lock("1.0.0"), true, "other"), next), false, "moved from another kind of Mac");
  assert.equal(sameLibraries(temp(), next), false);
});

test("the Claude that comes with the SDK is not downloaded, everything else is", () => {
  const lock = JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8"));
  const before = Object.keys(lock.packages);
  const after = withoutClaude(structuredClone(lock));
  const gone = before.filter((k) => !(k in after.packages));
  assert.ok(gone.length > 0);
  for (const k of gone) assert.match(k, /^node_modules\/@anthropic-ai\/claude-agent-sdk-(darwin|linux|win32)-/);
  assert.doesNotMatch(JSON.stringify(after), /claude-agent-sdk-(darwin|linux|win32)/);
  assert.ok(after.packages[`node_modules/@esbuild/${process.platform}-${process.arch}`]);
});

test("the bridge looks for programs where the Terminal does, then in its own Node", () => {
  const own = `${process.env.HOME}/.figmate/node/v2/bin`;
  assert.equal(servicePath(`/a:${process.env.HOME}/.figmate/node/v1/bin:/b`, `${own}/node`), `/a:/b:${own}`);
  assert.equal(servicePath(undefined, `${own}/node`), `/usr/bin:/bin:/usr/sbin:/sbin:${own}`);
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

/** The installer with GitHub and nodejs.org replaced by a folder. */
function offline(files: string, sum = "0".repeat(64)) {
  const text = readFileSync(join(root, "install.sh"), "utf8");
  const changed = text.replaceAll("https://github.com/ordinarist/figmate", `file://${files}`).replaceAll("https://nodejs.org/dist", `file://${files}`).replace("=https", "=file").replace(/^PLACES=.*$/m, "PLACES=").replace(/\b[0-9a-f]{64}\b/g, sum);
  assert.equal(changed.match(/https:\/\/(github|nodejs)\.[a-z]+\/(ordinarist|dist)/), null);
  return changed;
}
const pipe = (script: string, home: string, args: string[] = [], cwd = root) => spawnSync("/bin/bash", ["-s", "--", ...args], { cwd, input: script, env: { HOME: home, PATH: "/usr/bin:/bin" }, encoding: "utf8" });
function fakeRelease(files: string, path: string) {
  const at = join(files, "releases", path);
  mkdirSync(at, { recursive: true });
  const app = join(temp(), "figmate-1.2.3");
  mkdirSync(join(app, "scripts"), { recursive: true });
  writeFileSync(join(app, "scripts/install.mjs"), "");
  writeFileSync(join(app, "install.sh"), `echo "from ${path}: $*"\nexit "\${FAKE_EXIT:-0}"\n`);
  execFileSync("zip", ["-qr", join(at, "figmate.zip"), "figmate-1.2.3"], { cwd: join(app, "..") });
}

test("piped into bash, the newest release is downloaded and installed", () => {
  const files = temp();
  fakeRelease(files, "latest/download");
  // Started inside a checkout, which must not be mistaken for the source.
  const r = pipe(offline(files), temp());
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /from latest\/download: $/m);
});

test("an update installs exactly the version asked for, without questions", () => {
  const files = temp();
  fakeRelease(files, "download/v1.2.3");
  const dir = temp();
  // The installed copy has its own source next to it and must still download.
  cpSync(join(root, "scripts"), join(dir, "scripts"), { recursive: true });
  writeFileSync(join(dir, "install.sh"), offline(files));
  const go = (v: string) => spawnSync("/bin/bash", [join(dir, "install.sh"), "--update", v], { env: { HOME: temp(), PATH: "/usr/bin:/bin" }, encoding: "utf8" });
  assert.match(go("1.2.3").stdout, /from download\/v1\.2\.3: --quiet$/m);
  for (const bad of ["1.2.4", "../../x", ""]) assert.notEqual(go(bad).status, 0, bad);
});

test("a script cut off while downloading does nothing", () => {
  const home = temp();
  const whole = offline(temp());
  const r = pipe(whole.slice(0, whole.trimEnd().lastIndexOf("\n")), home);
  assert.equal(r.stdout, "");
  assert.deepEqual(readdirSync(home), []);
});

test("Node comes along by itself, and only if it is the expected file", () => {
  const files = temp(), home = temp(), source = temp();
  const version = /^NODE=(v\S+)/m.exec(readFileSync(join(root, "install.sh"), "utf8"))![1]!;
  const name = `node-${version}-darwin-${process.arch}`;
  mkdirSync(join(files, "x", name, "bin"), { recursive: true });
  mkdirSync(join(files, version));
  writeFileSync(join(files, "x", name, "bin/node"), '#!/bin/bash\n[ "$1" = -e ] || echo "ran $*"\n', { mode: 0o755 });
  const tar = join(files, version, `${name}.tar.gz`);
  execFileSync("tar", ["-czf", tar, "-C", join(files, "x"), name]);
  mkdirSync(join(source, "scripts"));
  writeFileSync(join(source, "scripts/install.mjs"), "");
  const go = (sum: string, answer = "y\n") => {
    writeFileSync(join(source, "install.sh"), offline(files, sum));
    return spawnSync("/bin/bash", [join(source, "install.sh")], { input: answer, env: { HOME: home, PATH: "/usr/bin:/bin" }, encoding: "utf8" });
  };
  for (const no of ["", "n\n"]) {
    const asked = go("0".repeat(64), no);
    assert.notEqual(asked.status, 0);
    assert.match(asked.stdout, /\[y\/N\]/);
    assert.equal(existsSync(join(home, ".figmate")), false, "nothing is downloaded without a yes");
  }
  const wrong = go("0".repeat(64));
  assert.notEqual(wrong.status, 0);
  assert.doesNotMatch(wrong.stdout, /ran/);
  assert.deepEqual(readdirSync(join(home, ".figmate/node")), []);
  const right = go(createHash("sha256").update(readFileSync(tar)).digest("hex"));
  assert.match(right.stdout, /ran .*install\.mjs/, right.stderr);
  assert.deepEqual(readdirSync(join(home, ".figmate/node")), [version]);
});

test("the Node of this Mac is used without asking, by the path that survives an upgrade", () => {
  const home = temp(), source = temp();
  mkdirSync(join(source, "scripts"));
  writeFileSync(join(source, "scripts/install.mjs"), "console.log(process.env.FIGMATE_NODE)");
  cpSync(join(root, "install.sh"), join(source, "install.sh"));
  mkdirSync(join(home, ".local/bin"), { recursive: true });
  symlinkSync(process.execPath, join(home, ".local/bin/node"));
  const r = spawnSync("/bin/bash", [join(source, "install.sh")], { env: { HOME: home, PATH: "/usr/bin:/bin" }, encoding: "utf8" });
  assert.equal(r.stdout.trim(), join(home, ".local/bin/node"), r.stderr);
  assert.equal(existsSync(join(home, ".figmate")), false);
});

test("npm is found next to Node, next to the real Node behind a link, or in the PATH", () => {
  const [link, real, path] = [temp(), temp(), temp()];
  const find = () => findNpm(join(link, "node"), join(real, "node"), `:${path}`);
  assert.throws(find, /thiếu npm/);
  for (const dir of [path, real, link]) {
    writeFileSync(join(dir, "npm"), "");
    assert.equal(find(), join(dir, "npm"));
  }
});

test("release notes are the section of that version only", () => {
  const log = "# Thay đổi\n\n## 1.1.0 — 2027-01-02\n\n- Mới\n\n## 1.0.0 — 2027-01-01\n\n- Cũ\n";
  assert.equal(changelogSection(log, "1.1.0"), "- Mới");
  assert.equal(changelogSection(log, "1.0.0"), "- Cũ");
  assert.throws(() => changelogSection(log, "1.0"), /CHANGELOG/);
});
