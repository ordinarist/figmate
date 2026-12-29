// What the chat needs to know about layers: kind, place, search.
import type { Kind, NodeRef, TokenRef } from "../shared/protocol.ts";
import { hex, nodeRef } from "./describe.ts";
import { fold } from "./fold.ts";

const KINDS: Record<string, Kind> = { FRAME: "frame", SECTION: "section", COMPONENT: "component", COMPONENT_SET: "component", INSTANCE: "instance", GROUP: "group", TEXT: "text" };
const BOXES = ["FRAME", "SECTION", "COMPONENT", "COMPONENT_SET", "INSTANCE"];

export function kindOf(n: any): Kind {
  if (KINDS[n.type]) return KINDS[n.type]!;
  return Array.isArray(n.fills) && n.fills.some((f: any) => f.type === "IMAGE" && f.visible !== false) ? "image" : "shape";
}

const isTop = (n: any) => n.parent?.type === "PAGE" || n.parent?.type === "SECTION";

export function layerRef(n: any): NodeRef {
  const ref: NodeRef = { ...nodeRef(n), kind: kindOf(n) };
  if (isTop(n)) return { ...ref, top: true };
  let up = n.parent;
  while (up && up.type !== "PAGE" && !BOXES.includes(up.type)) up = up.parent;
  return up && up.type !== "PAGE" ? { ...ref, parentName: up.name } : ref;
}

/** Layers directly on the page, or directly in a section. */
export const topFrames = (page: any): any[] => page.children.flatMap((n: any) => (n.type === "SECTION" ? [n, ...topFrames(n)] : [n]));

/**
 * Looks through every layer below root, outermost first. A page can hold a hundred thousand layers, so it
 * works in short slices and lets Figma breathe in between. Ends early when dropped() or out of time.
 */
export async function walk(root: any, match: (n: any) => boolean, o: { max: number; ms: number; dropped?: () => boolean }): Promise<{ found: any[]; complete: boolean }> {
  const found: any[] = [];
  const queue: any[] = [...root.children];
  const end = Date.now() + o.ms;
  let slice = Date.now();
  for (let i = 0; i < queue.length; i++) {
    try {
      const n = queue[i];
      if (match(n) && found.push(n) >= o.max) return { found, complete: i === queue.length - 1 };
      if ("children" in n) for (const c of n.children) queue.push(c);
    } catch { /* deleted while we were waiting */ }
    if (i % 32 || Date.now() - slice < 12) continue;
    if (Date.now() > end || o.dropped?.()) return { found, complete: false };
    await new Promise((r) => setTimeout(r, 0));
    slice = Date.now();
  }
  return { found, complete: true };
}

export async function searchLayers(page: any, query: string, limit = 8, dropped?: () => boolean): Promise<NodeRef[]> {
  const q = fold(query.trim());
  const found = q ? (await walk(page, (n) => fold(n.name).includes(q), { max: 300, ms: 2000, dropped })).found : topFrames(page);
  const rank = (n: any) => (isTop(n) ? 0 : BOXES.includes(n.type) ? 2 : 4) + (fold(n.name).startsWith(q) ? 0 : 1);
  return found.filter((n) => !n.removed).map((n) => ({ n, r: rank(n) })).sort((a, b) => a.r - b.r).slice(0, limit).map(({ n }) => layerRef(n));
}

export async function searchTokens(query: string, limit = 8): Promise<TokenRef[]> {
  const q = fold(query.trim());
  const [vars, text, color, effect, grid] = await Promise.all([
    figma.variables.getLocalVariablesAsync(), figma.getLocalTextStylesAsync(), figma.getLocalPaintStylesAsync(), figma.getLocalEffectStylesAsync(), figma.getLocalGridStylesAsync(),
  ]);
  const solid = (p: any) => (p?.type === "SOLID" ? { value: hex(p.color) } : {});
  const all: TokenRef[] = [
    ...vars.map((v: any): TokenRef => {
      const first: any = Object.values(v.valuesByMode)[0];
      const value = first && typeof first === "object" ? ("r" in first ? hex(first) : undefined) : String(first);
      return { id: v.id, name: v.name, type: "variable", ...(value === undefined ? {} : { value }) };
    }),
    ...text.map((s): TokenRef => ({ id: s.id, name: s.name, type: "text", value: `${s.fontName.family} ${s.fontSize}` })),
    ...color.map((s): TokenRef => ({ id: s.id, name: s.name, type: "color", ...solid(s.paints[0]) })),
    ...effect.map((s): TokenRef => ({ id: s.id, name: s.name, type: "effect" })),
    ...grid.map((s): TokenRef => ({ id: s.id, name: s.name, type: "grid" })),
  ];
  return all.filter((t) => fold(t.name).includes(q)).sort((a, b) => +!fold(a.name).startsWith(q) - +!fold(b.name).startsWith(q)).slice(0, limit);
}

let known = "";

/**
 * Names the file, so its chats are found again. Not a secret, so Math.random is enough.
 * Undo can take the saved id away, so this is called again at every turn and puts it back.
 */
export function fileId(): string {
  const saved = figma.root.getPluginData("fileId");
  if (saved) return (known = saved);
  known ||= "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === "x" ? r : (r & 3) | 8).toString(16);
  });
  figma.root.setPluginData("fileId", known);
  return known;
}
