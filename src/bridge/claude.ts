// The Claude Code that ships with the Agent SDK, and whether it is signed in.
import { execFile } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import type { ClaudeStatus } from "../shared/protocol.ts";
import { claudeEnv } from "./turn.ts";

export function claudePath(): string {
  const sdk = createRequire(import.meta.url).resolve("@anthropic-ai/claude-agent-sdk");
  const pkg = createRequire(sdk).resolve(`@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}/package.json`);
  return join(dirname(pkg), "claude");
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
export function checkClaude(): Promise<ClaudeStatus> {
  return new Promise((resolve) => {
    // Exit code 1 simply means "not signed in", so the output is read either way.
    execFile(claudePath(), ["auth", "status"], { env: claudeEnv(process.env), timeout: 10_000 }, (_err, stdout) => resolve(parseStatus(stdout)));
  });
}
