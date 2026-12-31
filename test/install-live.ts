// The real installer with real launchd, Node and npm, next to an installed Figmate without touching it:
// its own home folder, service name and port. Takes about a minute.  npm run test:install
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir, userInfo } from "node:os";
import { join } from "node:path";
import WebSocket from "ws";

const root = join(import.meta.dirname, "..");
const LABEL = "local.figmate-test", PORT = 39471;
const base = realpathSync(mkdtempSync(join(tmpdir(), "fcr-install-")));
const home = join(base, "home"), files = join(base, "github");
mkdirSync(home);
const env = { HOME: home, PATH: "/usr/bin:/bin:/usr/sbin:/sbin", npm_config_cache: join(homedir(), ".npm") };
const service = `gui/${userInfo().uid}/${LABEL}`;
process.on("exit", () => { spawnSync("launchctl", ["bootout", service]); rmSync(base, { recursive: true, force: true }); });

/** A copy of this checkout as another version, talking to the test's GitHub, service and port. */
function source(version: string, broken = false) {
  const dir = join(base, `figmate-${version}`);
  mkdirSync(dir);
  for (const f of ["scripts", "src", "install.sh", "package.json", "package-lock.json"]) cpSync(join(root, f), join(dir, f), { recursive: true });
  const edit = (file: string, from: string | RegExp, to: string) => {
    const text = readFileSync(join(dir, file), "utf8");
    assert.notEqual(text.replace(from, to), text, `${file}: ${from}`);
    writeFileSync(join(dir, file), text.replace(from, to));
  };
  edit("package.json", /"version": "[^"]+"/, `"version": "${version}"`);
  edit("package-lock.json", /"version": "[^"]+"/, `"version": "${version}"`);
  edit("install.sh", "REPO=https://github.com/ordinarist/figmate", `REPO=file://${files}`);
  edit("install.sh", '"=https"', '"=https,file"');
  edit("install.sh", /^PLACES=.*$/m, 'PLACES="$HOME/.local/bin"');
  edit("scripts/install.mjs", '"local.figmate"', `"${LABEL}"`);
  edit("scripts/install.mjs", "const claude = await login(false);", 'const claude = "ok";');
  edit("scripts/install.mjs", 'spawnSync("pbcopy", { input: manifest }).status === 0', "false");
  edit("src/shared/protocol.ts", /PORT = \d+/, `PORT = ${PORT}`);
  edit("src/bridge/update.ts", "await fetch(LATEST,", 'new Response(null, { headers: { location: "https://github.com/ordinarist/figmate/releases/tag/v9.0.1" } }) ?? await fetch(LATEST,');
  if (broken) edit("src/bridge/main.ts", "moveOldData();", 'throw new Error("broken on purpose");');
  return dir;
}
function publish(version: string, broken = false) {
  source(version, broken);
  const at = join(files, `releases/download/v${version}`);
  mkdirSync(at, { recursive: true });
  execFileSync("zip", ["-qr", join(at, "figmate.zip"), `figmate-${version}`], { cwd: base });
}
const token = () => readFileSync(join(home, ".figmate/token"), "utf8").trim();
/** Connects like the plugin does, and collects messages until one fits. */
async function talk(ok: (m: any) => boolean, say?: object, seconds = 60, after = "update"): Promise<any> {
  for (const end = Date.now() + seconds * 1000; Date.now() < end;) {
    const found = await new Promise((resolve) => {
      const ws = new WebSocket(`ws://127.0.0.1:${PORT}/?token=${token()}`);
      const stop = setTimeout(() => ws.close(), Math.max(0, end - Date.now()));
      ws.on("open", () => ws.send(JSON.stringify({ type: "hello", fileId: "00000000-0000-4000-8000-000000000000" })));
      ws.on("message", (raw) => {
        const m = JSON.parse(String(raw));
        if (say && m.type === after && (after !== "update" || m.state === "available")) { ws.send(JSON.stringify(say)); say = undefined; }
        if (ok(m)) { resolve(m); ws.close(); }
      });
      ws.on("error", () => {});
      ws.on("close", () => { clearTimeout(stop); resolve(null); });
    });
    if (found) return found;
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Hết giờ chờ.\n${["update.log", "bridge.log"].map((f) => existsSync(join(home, ".figmate", f)) ? readFileSync(join(home, ".figmate", f), "utf8") : "").join("\n---\n")}`);
}
const step = (text: string) => console.log(`${process.uptime().toFixed(0).padStart(3)}s  ${text}`);
const installed = () => JSON.parse(readFileSync(join(home, ".figmate/app/package.json"), "utf8")).version;

publish("9.0.1");
const first = spawnSync("/bin/bash", [join(source("9.0.0"), "install.sh")], { env, input: "y\n", encoding: "utf8" });
assert.equal(first.status, 0, first.stdout + first.stderr);
assert.equal((await talk((m) => m.type === "ready")).version, "9.0.0");
const plistFile = join(home, `Library/LaunchAgents/${LABEL}.plist`);
assert.match(readFileSync(plistFile, "utf8"), /\.figmate\/node\/v[\d.]+\/bin\/node/);
assert.deepEqual(readdirSync(join(home, ".figmate/app/node_modules/@anthropic-ai")).filter((n) => /-(darwin|linux|win32)-/.test(n)), [], "no Claude of its own");
// Only where this Mac has none in the shared places can "missing" be seen; elsewhere that one is found.
const shared = ["/opt/homebrew/bin/claude", "/usr/local/bin/claude"].some((f) => existsSync(f));
if (!shared) assert.equal((await talk((m) => m.type === "status")).login, "missing");
mkdirSync(join(home, ".local/bin"), { recursive: true });
symlinkSync(realpathSync(join(homedir(), ".local/bin/claude")), join(home, ".local/bin/claude"));
const status = await talk((m) => m.type === "status");
assert.match(status.version, /^\d+\.\d+\.\d+$/);
assert.ok(!["missing", "error"].includes(status.login), status.login);
step(shared ? "Tìm thấy Claude Code của máy" : "Chưa có Claude Code thì báo thiếu; cài xong là nhận ra, không cần khởi động lại");
const { docx, p } = await import("./make-files.ts");
const read = await talk((m) => m.type === "library_added", { type: "library_add", id: "a", name: "a.docx", data: docx(p("Xin chào")).toString("base64") }, 20, "ready");
assert.equal(read.item?.kind, "word", read.error);
step("Cài mới trên máy không có Node: chạy, đọc được file Word");

const mark = join(home, ".figmate/app/node_modules/.kept");
writeFileSync(mark, "");
await talk((m) => m.type === "ready" && m.version === "9.0.1", { type: "update" });
assert.ok(existsSync(mark), "an update with the same libraries does not install them again");
assert.match(readFileSync(plistFile, "utf8"), /\.figmate\/node\//, "the downloaded Node is kept without asking again");
step("Bấm Update: lên bản mới, dùng lại thư viện và Node đã tải");

// The new bridge answers a little before the installer has tidied up.
for (let i = 0; i < 40 && existsSync(join(home, ".figmate/app.old")); i++) await new Promise((r) => setTimeout(r, 250));
publish("9.0.2", true);
const bad = spawnSync("/bin/bash", [join(home, ".figmate/app/install.sh"), "--update", "9.0.2"], { env, encoding: "utf8" });
assert.notEqual(bad.status, 0);
assert.match(bad.stderr, /quay về bản trước/);
assert.equal((await talk((m) => m.type === "ready")).version, "9.0.1");
assert.equal(installed(), "9.0.1");
step("Bản mới bị hỏng: tự quay về bản cũ và chạy lại");

// This Mac gets its own Node: the next install uses that one and tidies up the download.
symlinkSync(process.execPath, join(home, ".local/bin/node"));
const own = spawnSync("/bin/bash", [join(base, "figmate-9.0.1/install.sh")], { env, input: "", encoding: "utf8" });
assert.equal(own.status, 0, own.stdout + own.stderr);
assert.equal((await talk((m) => m.type === "ready")).version, "9.0.1");
assert.ok(readFileSync(plistFile, "utf8").includes(`<string>${join(home, ".local/bin/node")}</string>`));
assert.deepEqual(readdirSync(join(home, ".figmate/node")), []);
const again = await talk((m) => m.type === "library_added", { type: "library_add", id: "b", name: "b.docx", data: docx(p("Xin chào")).toString("base64") }, 20, "ready");
assert.equal(again.item?.kind, "word", again.error);
step("Máy có Node: dùng luôn, xoá bản đã tải, vẫn đọc được file");

assert.deepEqual(readdirSync(join(home, ".figmate")).filter((n) => n.startsWith("app")), ["app"]);
execFileSync("/bin/bash", [join(home, ".figmate/app/install.sh"), "--remove"], { env });
assert.equal(existsSync(join(home, ".figmate/app")) || existsSync(join(home, ".figmate/node")) || existsSync(plistFile), false);
assert.notEqual(spawnSync("launchctl", ["print", service]).status, 0);
step("Gỡ: sạch, giữ lại chat");
process.exit(0);
