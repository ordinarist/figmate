import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const HOME_DIR = join(homedir(), ".figmate");
export const WORK_DIR = join(HOME_DIR, "work");

/** Before 0.2.0 the data lived under another name. Moves it once; never overwrites. */
export function moveOldData(from = join(homedir(), ".figma-claude"), to = HOME_DIR): void {
  if (!existsSync(join(from, "token")) || existsSync(join(to, "token"))) return;
  mkdirSync(to, { recursive: true, mode: 0o700 });
  for (const name of readdirSync(from)) if (!existsSync(join(to, name))) renameSync(join(from, name), join(to, name));
  if (!readdirSync(from).length) rmdirSync(from);
}

/** The secret the plugin must present. Created once per computer, readable only by its owner. */
export function loadToken(dir = HOME_DIR): string {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, "token");
  if (!existsSync(file)) writeFileSync(file, randomBytes(32).toString("hex"), { mode: 0o600 });
  chmodSync(file, 0o600);
  const token = readFileSync(file, "utf8").trim();
  if (!/^[0-9a-f]{64}$/.test(token)) throw new Error(`Mã bí mật trong ${file} không hợp lệ. Xoá file đó rồi chạy lại npm run build.`);
  return token;
}
