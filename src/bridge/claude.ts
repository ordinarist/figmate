// The Claude Code installed on this computer, and whether it is signed in. Figmate brings none of its own.
import { execFile } from "node:child_process";
import { accessSync, constants, statSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import type { ClaudeStatus } from "../shared/protocol.ts";
import { newer } from "./update.ts";

/** The Claude Code this Figmate was made with. Others work too (tried back to 2.1.122), but older ones pick older models. */
export const MADE_WITH = "2.1.358";

/** Only the Claude login on this computer is used, never an API key or another provider. */
export function claudeEnv(env: NodeJS.ProcessEnv): Record<string, string> {
  const drop = /^(ANTHROPIC_(API_KEY|AUTH_TOKEN|BASE_URL)|CLAUDE_CODE_USE_.*|CLAUDECODE)$/;
  return Object.fromEntries(Object.entries(env).filter((e): e is [string, string] => e[1] !== undefined && !drop.test(e[0])));
}

/** The usual places first: some apps put a stand-in of their own in the PATH. */
export function claudePlaces(home = homedir(), path = process.env.PATH ?? ""): string[] {
  const usual = [join(home, ".local/bin"), join(home, ".claude/local"), "/opt/homebrew/bin", "/usr/local/bin"];
  return [...usual, ...path.split(":").filter(isAbsolute)].map((dir) => join(dir, "claude"));
}

/** Looked up again each time, because Claude Code moves when it updates itself. */
export function findClaude(places = claudePlaces()): string | null {
  return places.find((file) => {
    try {
      accessSync(file, constants.X_OK);
      return statSync(file).isFile();
    } catch {
      return false;
    }
  }) ?? null;
}

export function claudePath(): string {
  const file = findClaude();
  if (!file) throw new Error("CLAUDE_MISSING");
  return file;
}

/** Only the plan name is kept: no email, no organisation. */
export function parseStatus(stdout: string): ClaudeStatus {
  try {
    const s = JSON.parse(stdout);
    if (!s.loggedIn) return { login: "none" };
    if (s.authMethod !== "claude.ai") return { login: "api_key" };
    return { login: "ok", ...(typeof s.subscriptionType === "string" ? { plan: s.subscriptionType } : {}) };
  } catch {
    return { login: "error" };
  }
}

/** Asks Claude Code itself; no message is sent, so nothing counts against the plan. */
export async function checkClaude(file = findClaude()): Promise<ClaudeStatus> {
  if (!file) return { login: "missing" };
  // Exit code 1 of "auth status" simply means "not signed in", so the output is read either way.
  const ask = (...args: string[]) => new Promise<string>((resolve) => {
    execFile(file, args, { env: claudeEnv(process.env), timeout: 10_000 }, (_err, stdout) => resolve(stdout));
  });
  const [said, status] = await Promise.all([ask("--version"), ask("auth", "status")]);
  const version = /^(\d+\.\d+\.\d+)\b/.exec(said)?.[1];
  if (!version) return { login: "error" };
  return { ...parseStatus(status), version, ...(newer(`v${MADE_WITH}`, version) ? { older: true } : {}) };
}
