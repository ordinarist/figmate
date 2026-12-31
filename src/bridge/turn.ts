// One user message = one Claude Code run, continued from the previous one by session id.
import { query, type Options, type SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import type { Chat, Effort, PickedLevel, TurnUsage } from "../shared/protocol.ts";
import { isUuid } from "./chats.ts";
import { claudeEnv, claudePath } from "./claude.ts";
import { WORK_DIR } from "./config.ts";
import { REVIEW_PROMPT, SYSTEM_PROMPT } from "./prompt.ts";
import { figmaTools, type CallPlugin } from "./tools.ts";

export const MODEL = { basic: "haiku", balanced: "sonnet", deep: "opus" } as const satisfies Record<PickedLevel, string>;

export interface TurnInput {
  chat: Pick<Chat, "sessionId">;
  prompt: string;
  images: Array<{ mime: string; data: string; label?: string }>;
  /** PDFs of this message, as base64. */
  documents?: Array<{ name: string; data: string }>;
  level: PickedLevel;
  effort: Effort;
  /** A fresh Claude that only looks: no history, no editing, nothing kept. */
  review?: boolean;
}

export type TurnEvent =
  | { type: "text"; text: string }
  | { type: "text_break" }
  | { type: "session"; sessionId: string }
  | { type: "limit"; window: string; percent: number | null; resetsAt: number | null }
  | { type: "error"; text: string };

export const isLostSession = (err: unknown) => /No conversation found/i.test(err instanceof Error ? err.message : String(err));

export function buildOptions(input: TurnInput, call: CallPlugin, abort: AbortController): Options {
  return {
    abortController: abort,
    cwd: WORK_DIR,
    env: claudeEnv(process.env),
    pathToClaudeCodeExecutable: claudePath(),
    systemPrompt: input.review ? REVIEW_PROMPT : SYSTEM_PROMPT,
    tools: [], // no shell, no file access
    settingSources: [], // no user skills, hooks, plugins or rules
    strictMcpConfig: true,
    mcpServers: { figma: figmaTools(call, input.review) },
    allowedTools: ["mcp__figma__*"],
    permissionMode: "dontAsk",
    includePartialMessages: true,
    model: MODEL[input.level],
    effort: input.effort === "auto" ? "medium" : input.effort,
    maxTurns: 80,
    ...(input.review ? { persistSession: false } : isUuid(input.chat.sessionId) ? { resume: input.chat.sessionId } : {}),
  };
}

const HELP: Record<string, string> = {
  missing: "Claude Code is not installed on this computer. Click the dot at the top to see how to install it, then send the message again.",
  authentication_failed: "Claude is not signed in on this computer. Click the dot at the top to see how to sign in, then send the message again.",
  billing_error: "There is a billing problem with the Claude plan. Check it on claude.ai.",
  rate_limit: "The Claude plan has reached its limit. Try again after it resets.",
  overloaded: "Claude is overloaded. Try again in a few minutes.",
};

export function explain(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err);
  if (text === "CLAUDE_MISSING") return HELP.missing!;
  if (/not logged in|\/login|authenticat|401/i.test(text)) return HELP.authentication_failed!;
  if (/usage limit|rate.?limit|429/i.test(text)) return HELP.rate_limit!;
  return `Claude ran into a problem: ${text.slice(0, 400)}`;
}

async function* withAttachments(input: TurnInput): AsyncGenerator<SDKUserMessage> {
  const images = input.images.flatMap((i) => [...(i.label ? [{ type: "text" as const, text: i.label }] : []), { type: "image" as const, source: { type: "base64" as const, media_type: i.mime as "image/png", data: i.data } }]);
  const documents = (input.documents ?? []).map((d) => ({ type: "document" as const, title: d.name, source: { type: "base64" as const, media_type: "application/pdf" as const, data: d.data } }));
  yield { type: "user", parent_tool_use_id: null, message: { role: "user", content: [...documents, ...images, { type: "text", text: input.prompt }] } };
}

/** Throws only when the Claude session is gone (see isLostSession); everything else is emitted as an error. */
export async function runTurn(input: TurnInput, call: CallPlugin, emit: (e: TurnEvent) => void, abort: AbortController): Promise<TurnUsage | null> {
  let toolCalls = 0;
  let usage: TurnUsage | null = null;
  let reported = false;
  const fail = (text: string) => {
    if (!reported) emit({ type: "error", text });
    reported = true;
  };
  const counted: CallPlugin = (name, args) => {
    toolCalls++;
    return call(name, args);
  };
  try {
    for await (const m of query({ prompt: input.images.length || input.documents?.length ? withAttachments(input) : input.prompt, options: buildOptions(input, counted, abort) })) {
      if (m.type === "system" && m.subtype === "init") emit({ type: "session", sessionId: m.session_id });
      else if (m.type === "stream_event") {
        const ev = m.event;
        if (ev.type === "content_block_start" && ev.content_block.type === "text") emit({ type: "text_break" });
        else if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") emit({ type: "text", text: ev.delta.text });
      } else if (m.type === "assistant" && m.error) fail(HELP[m.error] ?? `Claude ran into a problem: ${m.error}`);
      else if (m.type === "rate_limit_event") {
        const i = m.rate_limit_info;
        emit({ type: "limit", window: i.rateLimitType ?? "", percent: i.utilization ?? null, resetsAt: i.resetsAt ?? null });
      } else if (m.type === "result") {
        if (m.subtype !== "success" && m.errors.some(isLostSession)) throw new Error(m.errors.join("; "));
        const u = m.usage;
        usage = {
          seconds: Math.round(m.duration_ms / 1000),
          toolCalls,
          inputTokens: u.input_tokens + (u.cache_creation_input_tokens ?? 0),
          cachedTokens: u.cache_read_input_tokens ?? 0,
          outputTokens: u.output_tokens,
        };
        if (m.subtype === "error_max_turns") fail(input.review ? "This was too much to review at once. Select a smaller part and try again." : "This was too long, so it paused. Send “continue” to carry on.");
        else if (m.subtype !== "success") fail(explain(m.errors.join("; ") || m.subtype));
        else if (m.is_error) fail(explain(m.result));
      }
    }
  } catch (err) {
    if (isLostSession(err)) throw err;
    if (!abort.signal.aborted) fail(explain(err));
  }
  return usage;
}
