// Wording and typing rules, without any DOM so they can be tested.
import type { Effort, Kind, Level, NodeRef, TokenRef, Used } from "../../shared/protocol.ts";

export const KINDS: Record<Kind, { label: string; icon: string }> = {
  frame: { label: "Frame", icon: "#" },
  section: { label: "Section", icon: "▭" },
  component: { label: "Component", icon: "❖" },
  instance: { label: "Instance", icon: "◇" },
  group: { label: "Group", icon: "⬚" },
  text: { label: "Text", icon: "T" },
  image: { label: "Image", icon: "▣" },
  shape: { label: "Shape", icon: "○" },
};
export const LEVELS: Record<Level, { label: string; hint: string }> = {
  auto: { label: "Auto", hint: "Picks the level for each message" },
  basic: { label: "Basic (Haiku)", hint: "Text, colour, spacing" },
  balanced: { label: "Balanced (Sonnet)", hint: "Sections, most pages" },
  deep: { label: "Advanced (Opus)", hint: "Whole pages, hard layouts" },
};
export const EFFORTS: Record<Effort, string> = { auto: "Auto", low: "Quick", medium: "Normal", high: "Deep" };

export interface Trigger { char: "@" | "{" | "/"; query: string; start: number }

/** The name being typed at the caret, if any. Names may contain spaces, so the search runs back to the nearest mark on the line. */
export function trigger(value: string, caret: number): Trigger | null {
  const line = value.lastIndexOf("\n", caret - 1) + 1;
  for (let i = caret - 1; i >= line && caret - i <= 41; i--) {
    const char = value[i]!;
    if (char === "}") return null;
    if (char !== "@" && char !== "{" && !(char === "/" && i === 0)) continue;
    if (i > line && !/\s/.test(value[i - 1]!)) continue;
    const query = value.slice(i + 1, caret);
    return char === "/" && /\s/.test(query) ? null : { char, query, start: i };
  }
  return null;
}

export function insert(value: string, start: number, caret: number, word: string): { value: string; caret: number } {
  const rest = value.slice(caret);
  return { value: value.slice(0, start) + word + (/^\s/.test(rest) ? "" : " ") + rest, caret: start + word.length + 1 };
}

export function uniqueLabel(name: string, taken: string[]): string {
  let label = name;
  for (let i = 2; taken.includes(label); i++) label = `${name} (${i})`;
  return label;
}

export const kindOf = (n: NodeRef) => KINDS[n.kind ?? "shape"];

export function summarize(nodes: NodeRef[], total = nodes.length): string {
  if (total > nodes.length) return `${total} layers, first ${nodes.length} sent`;
  const count = new Map<string, number>();
  for (const n of nodes) count.set(kindOf(n).label, (count.get(kindOf(n).label) ?? 0) + 1);
  return `${nodes.length} layers: ${[...count].sort((a, b) => b[1] - a[1]).map(([label, n]) => `${n} ${label}`).join(", ")}`;
}

export function chipText(n: NodeRef): string {
  const name = n.label?.slice(1) ?? n.name;
  if (n.top && n.width !== undefined) return `${name} ${Math.round(n.width)}×${Math.round(n.height ?? 0)}`;
  return n.parentName ? `${n.parentName} › ${name}` : name;
}

export const contextNodes = (pinned: NodeRef[], selected: NodeRef[]): NodeRef[] => [...pinned, ...selected.filter((s) => !pinned.some((p) => p.id === s.id))];

export const usedTokens = (text: string, tokens: TokenRef[]): TokenRef[] => tokens.filter((t) => text.includes(`{${t.name}}`));

export function usedLine(u: Used): string {
  const time = u.seconds < 60 ? `${u.seconds}s` : `${Math.floor(u.seconds / 60)}m ${u.seconds % 60}s`;
  return [...(u.auto ? ["Auto"] : []), LEVELS[u.level].label, time, ...(u.toolCalls ? [`${u.toolCalls} action${u.toolCalls === 1 ? "" : "s"}`] : [])].join(" · ");
}

export function keyAction(e: { key: string; shiftKey: boolean; isComposing: boolean }, menuOpen: boolean): "send" | "accept" | "close" | "up" | "down" | null {
  if (e.isComposing || e.shiftKey) return null; // the input method still owns this key
  if (e.key === "Enter") return menuOpen ? "accept" : "send";
  if (!menuOpen) return null;
  return ({ Tab: "accept", Escape: "close", ArrowUp: "up", ArrowDown: "down" } as const)[e.key as "Tab"] ?? null;
}

export function fitSize(w: number, h: number, max: number): { width: number; height: number } {
  const k = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}

export function ago(iso: string, now = Date.now()): string {
  const min = Math.floor((now - Date.parse(iso)) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  if (min < 24 * 60) return `${Math.floor(min / 60)} h ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
