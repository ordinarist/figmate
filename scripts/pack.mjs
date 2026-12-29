// Makes release/figmate-<version>.zip from the git tag, so only committed files can get in.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const tag = `v${version}`;
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
try {
  git("rev-parse", "--verify", `refs/tags/${tag}`);
} catch {
  console.error(`Chưa có tag ${tag}. Commit xong thì chạy: git tag -a ${tag} -m "${version}"`);
  process.exit(1);
}
const file = join("release", `figmate-${version}.zip`);
mkdirSync(join(root, "release"), { recursive: true });
git("archive", "--format=zip", `--prefix=figmate-${version}/`, "-o", file, tag);
console.log(`Đã tạo ${join(root, file)}`);
