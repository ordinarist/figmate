// Installs the bridge for this user: files in ~/.figmate/app, started by macOS at login.
// install.sh finds or downloads the Node that runs this.
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const LABEL = "local.figmate";
const HOME = join(homedir(), ".figmate");
const APP = join(HOME, "app");
const OLD = `${APP}.old`;
const NODES = join(HOME, "node");
const PLIST = join(homedir(), "Library", "LaunchAgents", `${LABEL}.plist`);
const SKIP = ["node_modules", "dist", ".git", "tmp", "release", ".superpowers"];
/** For tests: only files, no autostart, login or Finder. */
const filesOnly = !!process.env.FIGMATE_FILES_ONLY;

export function nodeOk(version) {
  const [major, minor] = version.split(".").map(Number);
  return major > 22 || (major === 22 && minor >= 18);
}

const xml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function plist({ node, app, log }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key><array><string>${xml(node)}</string><string>${xml(join(app, "src/bridge/main.ts"))}</string></array>
  <key>EnvironmentVariables</key><dict><key>HOME</key><string>${xml(homedir())}</string></dict>
  <key>WorkingDirectory</key><string>${xml(app)}</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>StandardOutPath</key><string>${xml(log)}</string>
  <key>StandardErrorPath</key><string>${xml(log)}</string>
</dict>
</plist>
`;
}

const service = `gui/${userInfo().uid}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (text) => console.log(text);
/** macOS starts the bridge without the settings of this Terminal, so check the login the same way. */
const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|ANTHROPIC)/.test(k)));

function stopService() {
  if (!filesOnly) spawnSync("launchctl", ["bootout", `${service}/${LABEL}`], { stdio: "ignore" });
}

async function startService(file = plist({ node: process.execPath, app: APP, log: join(HOME, "bridge.log") })) {
  mkdirSync(dirname(PLIST), { recursive: true });
  writeFileSync(PLIST, file);
  stopService();
  // launchd may still be closing the old one for a moment.
  for (let i = 0; ; i++) {
    const r = spawnSync("launchctl", ["bootstrap", service, PLIST], { encoding: "utf8" });
    if (r.status === 0) return;
    if (i === 9) throw new Error(`Không đặt được tự chạy: ${r.stderr.trim()}`);
    await sleep(500);
  }
}

/** Version of the bridge that answers on this computer, or null. Waits for the wanted one, as the old one may still be closing. */
async function runningVersion(wanted) {
  const { PORT } = await import(pathToFileURL(join(APP, "src/shared/protocol.ts")).href);
  const token = readFileSync(join(HOME, "token"), "utf8").trim();
  let seen = null;
  for (let i = 0; i < 40; i++) {
    const version = await new Promise((resolve) => {
      const ws = new WebSocket(`ws://127.0.0.1:${PORT}/?token=${token}`);
      ws.onmessage = (e) => { resolve(JSON.parse(e.data).version ?? "cũ"); ws.close(); };
      ws.onerror = () => resolve(null);
    });
    seen = version ?? seen;
    if (seen === wanted) break;
    await sleep(500);
  }
  return seen;
}

/** Whether the libraries of an installed version can serve another one: complete, for this kind of Mac, and the same list. */
export function sameLibraries(from, to) {
  const list = (dir) => {
    const lock = JSON.parse(readFileSync(join(dir, "package-lock.json"), "utf8"));
    delete lock.version;
    delete lock.packages[""].version;
    return JSON.stringify(lock);
  };
  try {
    return existsSync(join(from, "node_modules/.package-lock.json")) // npm writes it last
      && existsSync(join(from, `node_modules/@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}/package.json`))
      && list(from) === list(to);
  } catch {
    return false;
  }
}

/** Shares the disk space with the copy it comes from, so 400 MB take a moment and no download. */
function reuseLibraries(next) {
  if (!sameLibraries(APP, next)) return false;
  if (spawnSync("/bin/cp", ["-cRp", join(APP, "node_modules"), join(next, "node_modules")], { stdio: "ignore" }).status === 0) return true;
  rmSync(join(next, "node_modules"), { recursive: true, force: true });
  return false;
}

/** reuse: only for updates. Installing again by hand gets everything fresh, which also repairs damaged libraries. */
function copyApp(source, reuse) {
  const next = `${APP}.new`;
  // Everything is prepared aside, so a failure here leaves the installed version working.
  rmSync(next, { recursive: true, force: true });
  mkdirSync(HOME, { recursive: true, mode: 0o700 });
  cpSync(source, next, { recursive: true, filter: (from) => dirname(from) !== source || !SKIP.includes(basename(from)) });
  const kept = reuse && reuseLibraries(next);
  const npm = join(dirname(process.execPath), "npm");
  const env = { ...process.env, PATH: `${dirname(process.execPath)}:${process.env.PATH ?? ""}` };
  if (kept) say("Thư viện không đổi nên dùng lại.");
  else execFileSync(existsSync(npm) ? npm : "npm", ["ci", "--ignore-scripts", "--omit=dev", "--no-audit", "--no-fund"], { cwd: next, env, stdio: ["ignore", "ignore", "inherit"] });
  execFileSync(process.execPath, [join(next, "scripts/build.mjs")], { cwd: next, stdio: ["ignore", "ignore", "inherit"] });
  if (!existsSync(join(next, "dist", "manifest.json"))) throw new Error("Build không tạo ra plugin. Bản đang dùng được giữ nguyên.");
  stopService();
  if (existsSync(APP)) {
    rmSync(OLD, { recursive: true, force: true });
    renameSync(APP, OLD);
  }
  renameSync(next, APP);
}

/** Puts the version before this one back, with the Node it ran on. */
async function goBack(oldPlist) {
  stopService();
  rmSync(APP, { recursive: true, force: true });
  renameSync(OLD, APP);
  if (oldPlist) await startService(oldPlist);
}

/** Once the new version runs, the one before it and its Node are no longer needed. */
function cleanUp() {
  rmSync(OLD, { recursive: true, force: true });
  const inUse = basename(dirname(dirname(process.execPath)));
  if (existsSync(join(NODES, inUse))) for (const name of readdirSync(NODES)) if (name !== inUse) rmSync(join(NODES, name), { recursive: true, force: true });
}

async function login(force) {
  for (const k of Object.keys(process.env)) if (!(k in cleanEnv())) delete process.env[k];
  const { checkClaude, claudePath } = await import(pathToFileURL(join(APP, "src/bridge/claude.ts")).href);
  if (!force && (await checkClaude()).login === "ok") return true;
  say("Mở trình duyệt để đăng nhập tài khoản Claude…");
  spawnSync(claudePath(), ["auth", "login"], { stdio: "inherit" });
  return (await checkClaude()).login === "ok";
}

async function main(args) {
  const source = realpathSync(join(dirname(fileURLToPath(import.meta.url)), ".."));
  // The folder this was started from may be replaced below.
  process.chdir(homedir());
  const { version } = JSON.parse(readFileSync(join(source, "package.json"), "utf8"));

  if (args.includes("--remove")) {
    stopService();
    rmSync(PLIST, { force: true });
    for (const dir of [APP, OLD, NODES]) rmSync(dir, { recursive: true, force: true });
    return say(`Đã gỡ ứng dụng và phần tự chạy.\nCác chat vẫn còn ở ${join(HOME, "chats")}. Muốn xoá hẳn thì xoá thư mục ${HOME}.`);
  }
  if (!nodeOk(process.versions.node)) throw new Error(`Cần Node.js 22.18 trở lên, máy này có ${process.versions.node}. Tải bản LTS ở https://nodejs.org rồi chạy lại.`);
  if (process.platform !== "darwin") throw new Error("Bộ cài này chỉ dành cho macOS.");

  if (args.includes("--dry-run")) {
    return say([`Sẽ cài Figmate ${version}:`, `1. Chép vào ${APP}`, "2. Dùng Node.js riêng trong ~/.figmate/node, npm ci --ignore-scripts --omit=dev, rồi build với mã bí mật của máy này", "3. Đăng nhập Claude nếu chưa có", `4. Tự chạy khi mở máy: ${PLIST} (${LABEL})`].join("\n"));
  }
  if (args.includes("--login") && existsSync(APP)) {
    if (!(await login(true))) throw new Error("Chưa đăng nhập được. Chạy lại lệnh này để thử lần nữa.");
    return say("Đã đăng nhập. Quay lại Figma và bấm “Check again”.");
  }

  say(`Đang cài Figmate ${version}. Lần đầu tải khoảng vài trăm MB…`);
  // An update from inside the plugin: nobody is at the Terminal.
  const quiet = args.includes("--quiet");
  const oldPlist = existsSync(PLIST) ? readFileSync(PLIST, "utf8") : null;
  copyApp(source, quiet);
  if (filesOnly) return cleanUp();
  let running = null, reason = "";
  try {
    await startService();
    running = await runningVersion(version);
  } catch (err) {
    reason = ` ${err.message}`;
  }
  if ((running === null || (quiet && running !== version)) && existsSync(OLD)) {
    await goBack(oldPlist);
    throw new Error(`Bản ${version} không chạy được nên đã quay về bản trước.${reason} Xem thêm trong ${join(HOME, "bridge.log")}.`);
  }
  cleanUp();
  if (reason) throw new Error(reason.trim());
  if (quiet) return say(`Đã cập nhật lên bản ${version}.`);
  const signedIn = await login(false);
  const manifest = join(APP, "dist", "manifest.json");
  if (running !== version) {
    say(running
      ? "\nCòn một cầu nối bản khác đang chạy trong Terminal. Tắt cửa sổ đó (Ctrl+C), bản vừa cài sẽ tự chạy sau ít giây."
      : `\nCầu nối chưa chạy được. Xem lỗi trong ${join(HOME, "bridge.log")}.`);
  }
  if (!signedIn) say("\nClaude chưa đăng nhập. Chạy: bash ~/.figmate/app/install.sh --login");
  const copied = spawnSync("pbcopy", { input: manifest }).status === 0;
  say(`\nĐã cài bản ${version}. Từ giờ không cần mở Terminal nữa.

Chỉ làm một lần, trong Figma Desktop:
  Plugins → Development → Import plugin from manifest…
  Chọn file: ${manifest}
  (Trong hộp chọn file, nhấn Cmd+Shift+G rồi ${copied ? "Cmd+V, đường dẫn đã được chép sẵn" : "dán đường dẫn trên"}.)

Sau đó mở bằng: Plugins → Development → Figmate`);
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2)).then(() => process.exit(0), (err) => {
    console.error(`\nLỗi: ${err.message}`);
    process.exit(1);
  });
}
