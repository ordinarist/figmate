// One card, one thing to do. It takes the place of the message box while something blocks the chat.
import type { ClaudeStatus } from "../../shared/protocol.ts";
import { copy, h } from "./dom.ts";

const INSTALL = "bash ~/.figmate/app/install.sh";
const GET_CLAUDE = "curl -fsSL https://claude.ai/install.sh | bash";

export const OLDER = "This Claude Code still works, but it may use older Claude models. To update it, run “claude update” in Terminal.";

export interface Health { connected: boolean; waited: boolean; status: ClaudeStatus | null; bridge: string | null; plugin: string; /** The user pressed "Check again" and waits */ checking?: boolean; /** What came of it */ result?: string | null }

export function problem(s: Health): { title: string; how: string; command?: string } | null {
  if (!s.connected) return s.waited ? { title: "Can’t reach Claude on this computer.", how: "Open Terminal, paste this command and press Enter:", command: INSTALL } : null;
  if (s.bridge !== null && s.bridge !== s.plugin) return { title: "Figmate was updated.", how: "Close the plugin and open it again." };
  if (s.status?.login === "missing") return { title: "Claude Code is not installed on this computer.", how: "Figmate needs it to work. Open Terminal, paste this command and wait until it finishes:", command: GET_CLAUDE };
  if (s.status?.login === "none") return { title: "Claude is not signed in on this computer.", how: "Open Terminal, paste this command, then sign in in the browser:", command: `${INSTALL} --login` };
  if (s.status?.login === "api_key") return { title: "This computer uses an API key, not a Claude plan.", how: "Open Terminal, paste this command, then sign in with your Claude account:", command: `${INSTALL} --login` };
  return null;
}

export function healthLine(s: Health): string {
  if (!s.connected) return s.waited ? "Not connected" : "Connecting…";
  if (s.status?.login === "error") return "Connected, sign-in not checked";
  const plan = s.status?.plan;
  return plan ? `Connected · ${plan[0]!.toUpperCase()}${plan.slice(1)} plan` : "Connected";
}

export function statusCard(root: HTMLElement, on: { retry: () => void; close: () => void }) {
  return (s: Health) => {
    const p = problem(s);
    const copyButton = h("button", {}, "Copy command");
    copyButton.onclick = async () => { copyButton.textContent = (await copy(p!.command!)) ? "Copied" : "Select it and copy"; };
    root.replaceChildren(
      h("b", {}, p?.title ?? healthLine(s)),
      h("p", {}, p?.how ?? `Figmate ${s.plugin}${s.status?.version ? ` · Claude Code ${s.status.version}` : ""}`),
      ...(!p && s.connected && s.status?.older ? [h("p", {}, OLDER)] : []),
      ...(p?.command ? [h("code", {}, p.command)] : []),
      h("p", { class: "result", role: "status" }, s.checking ? "" : s.result ?? ""),
      h("div", { class: "actions" }, p?.command && copyButton, h("button", { onclick: on.retry, disabled: !!s.checking }, s.checking ? "Checking…" : "Check again"), !p && h("button", { onclick: on.close }, "Close")));
  };
}
