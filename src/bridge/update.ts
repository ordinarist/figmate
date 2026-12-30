// Looks for a newer release on GitHub, and starts the installer when the user asks for it.
import { spawn } from "node:child_process";
import { closeSync, openSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { HOME_DIR } from "./config.ts";

const LATEST = "https://github.com/ordinarist/figmate/releases/latest";
const MINUTE = 60_000, HOUR = 60 * MINUTE;

/** The version in a release tag if it is higher than ours. Anything but vX.Y.Z is ignored. */
export function newer(tag: unknown, current: string): string | null {
  const version = /^v(\d+\.\d+\.\d+)$/.exec(String(tag))?.[1];
  if (!version) return null;
  const [a, b] = [version, current].map((v) => v.split(".").map(Number)) as [number[], number[]];
  const i = a.findIndex((n, at) => n !== b[at]);
  return i >= 0 && a[i]! > b[i]! ? version : null;
}

/** Read from where the page redirects to: GitHub's API refuses shared addresses (VPN, iCloud Private Relay) after 60 questions an hour. Nothing about the user or the computer is sent. */
export async function latestTag(): Promise<unknown> {
  const r = await fetch(LATEST, { method: "HEAD", redirect: "manual", headers: { "user-agent": "figmate" }, signal: AbortSignal.timeout(10_000) });
  const tag = /\/releases\/tag\/([^/]+)$/.exec(r.headers.get("location") ?? "")?.[1];
  if (!tag) throw new Error(`GitHub ${r.status}`);
  return tag;
}

/** byHand: the user pressed "Check again". */
export function updateChecker(current: string, ask = latestTag, now = Date.now): (byHand?: boolean) => Promise<{ version: string | null; failed: boolean }> {
  let known: string | null = null, failed = false;
  let last = -Infinity, next = -Infinity;
  let asking: Promise<void> | null = null;
  return async (byHand = false) => {
    if (!asking && (now() >= next || (byHand && now() - last >= MINUTE))) {
      last = now();
      next = last + 24 * HOUR;
      asking = ask()
        .then((tag) => { known = newer(tag, current); failed = false; }, () => { next = last + HOUR; failed = true; })
        .finally(() => { asking = null; });
    }
    await asking;
    return { version: known, failed };
  };
}

/** Rejects if the installer fails. On success this process is replaced before the promise settles. */
export function installUpdate(version: string, app = join(HOME_DIR, "app")): Promise<void> {
  return new Promise((resolve, reject) => {
    const log = openSync(join(HOME_DIR, "update.log"), "w", 0o600);
    // Its own process group, because the installer stops this bridge halfway.
    const child = spawn("/bin/bash", [join(app, "install.sh"), "--update", version], { cwd: homedir(), detached: true, stdio: ["ignore", log, log] });
    closeSync(log);
    child.on("error", reject);
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`Bộ cài dừng với mã ${code}. Xem ~/.figmate/update.log.`))));
    child.unref();
  });
}
