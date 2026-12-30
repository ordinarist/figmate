// Checks, tags, packs and publishes the version in package.json.  npm run release [-- --dry-run]
import { execFileSync, spawn } from "node:child_process";
import { copyFileSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = "ordinarist/figmate";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/** What the changelog says about one version, without its heading. */
export function changelogSection(text, version) {
  const part = text.split(/^## /m).slice(1).find((s) => s.split(/\s/, 1)[0] === version);
  const notes = part?.slice(part.indexOf("\n")).trim();
  if (!notes) throw new Error(`CHANGELOG.md chưa có mục cho bản ${version}.`);
  return notes;
}

const out = (cmd, ...args) => execFileSync(cmd, args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const has = (cmd, ...args) => { try { out(cmd, ...args); return true; } catch { return false; } };

function check(script) {
  return new Promise((resolve, reject) => {
    const child = spawn("npm", ["run", "--silent", script], { cwd: root });
    let text = "";
    for (const s of [child.stdout, child.stderr]) s.on("data", (d) => { text += d; });
    child.on("error", reject);
    child.on("exit", (code) => (code === 0 ? (console.log(`  ✓ ${script}`), resolve()) : reject(new Error(`${script} không qua:\n${text.slice(-3000)}`))));
  });
}

async function main(args) {
  const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const tag = `v${version}`;
  const notes = changelogSection(readFileSync(join(root, "CHANGELOG.md"), "utf8"), version);
  const dry = args.includes("--dry-run");
  if (!dry) {
    if (out("git", "branch", "--show-current") !== "main") throw new Error("Chỉ phát hành từ nhánh main.");
    if (out("git", "status", "--porcelain")) throw new Error("Còn thay đổi chưa commit.");
    out("gh", "auth", "status");
    if (has("gh", "release", "view", tag, "-R", REPO)) throw new Error(`Bản ${version} đã phát hành rồi. Tăng version trong package.json.`);
    if (has("git", "rev-parse", "--verify", `refs/tags/${tag}`) && out("git", "rev-parse", `${tag}^{commit}`) !== out("git", "rev-parse", "HEAD")) throw new Error(`Tag ${tag} đang trỏ vào commit khác.`);
  }
  console.log(`Kiểm tra bản ${version}…`);
  await Promise.all(["typecheck", "test", "test:ui"].map(check));
  if (dry) return console.log(`\nGhi chú phát hành:\n${notes}\n\nChạy thử thôi, chưa đưa gì lên GitHub.`);

  if (!has("git", "rev-parse", "--verify", `refs/tags/${tag}`)) out("git", "tag", "-a", tag, "-m", version);
  out(process.execPath, "scripts/pack.mjs");
  // The installer downloads this fixed name.
  const zip = join(root, "release", "figmate.zip");
  copyFileSync(join(root, "release", `figmate-${version}.zip`), zip);
  // Signed in as the gh account, whatever other account git remembers.
  out("git", "-c", "credential.helper=", "-c", "credential.helper=!gh auth git-credential", "push", "--atomic", "origin", "main", tag);
  console.log(out("gh", "release", "create", tag, zip, "-R", REPO, "--verify-tag", "--latest", "--title", `Figmate ${version}`, "--notes", notes));
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2)).catch((err) => { console.error(`\nLỗi: ${err.stderr || err.message}`); process.exit(1); });
}
