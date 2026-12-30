// Things a review should calculate rather than guess from a picture.
import { hex, nodeRef } from "./describe.ts";
import { walk } from "./layers.ts";

type Rgb = { r: number; g: number; b: number };
type Box = { x: number; y: number; width: number; height: number };

const MAX = 30;
const TAP = 44, PHONE = 600, SMALL_TEXT = 12;
const TAPPABLE = /(^|[^a-z])(button|btn|cta|link|tab|menu|input|checkbox|radio|toggle|switch|icon)s?([^a-z]|$)|nút/i;

const light = (c: Rgb) => [c.r, c.g, c.b].map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);
export function contrast(a: Rgb, b: Rgb): number {
  const [x, y] = [light(a), light(b)];
  return Math.round(((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)) * 100) / 100;
}
const over = (top: Rgb, alpha: number, under: Rgb): Rgb => ({ r: top.r * alpha + under.r * (1 - alpha), g: top.g * alpha + under.g * (1 - alpha), b: top.b * alpha + under.b * (1 - alpha) });

const visible = (paints: any): any[] => (Array.isArray(paints) ? paints.filter((p) => p.visible !== false && (p.opacity ?? 1) > 0.02) : []);
const covers = (b: Box | null | undefined, x: number, y: number) => !!b && x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height;

/** The colour behind the middle of a layer; "picture" when it is a photo or gradient. */
function behind(n: any): Rgb | "picture" {
  const box: Box = n.absoluteBoundingBox;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  const seen: Array<{ color: Rgb; alpha: number }> = [];
  let result: "picture" | "solid" | null = null;
  const paint = (node: any, opacity: number) => {
    for (const p of visible(node.fills).reverse()) {
      if (p.type !== "SOLID") { result = "picture"; return; }
      const alpha = (p.opacity ?? 1) * opacity;
      seen.push({ color: p.color, alpha });
      if (alpha > 0.98) { result = "solid"; return; }
    }
  };
  const inside = (node: any, opacity: number) => {
    if (node.visible === false || node.type === "TEXT" || !covers(node.absoluteBoundingBox, x, y)) return;
    const o = opacity * (node.opacity ?? 1);
    const kids = "children" in node ? node.children : [];
    for (let i = kids.length - 1; i >= 0 && !result; i--) inside(kids[i], o);
    if (!result) paint(node, o);
  };
  for (let cur = n; !result && cur.parent && cur.parent.type !== "PAGE"; cur = cur.parent) {
    const around = cur.parent.children;
    for (let i = around.findIndex((c: any) => c.id === cur.id) - 1; i >= 0 && !result; i--) inside(around[i], 1);
    if (!result) paint(cur.parent, 1);
  }
  if (result === "picture") return "picture";
  return seen.reduceRight((under, s) => over(s.color, s.alpha, under), { r: 1, g: 1, b: 1 } as Rgb);
}

export async function measure(root: any): Promise<any> {
  const out = { texts_checked: 0, low_contrast: [] as any[], text_on_picture: [] as any[], small_text: [] as any[], small_targets: [] as any[], sticks_out: [] as any[], cut_text: [] as any[] };
  const add = (list: any[], n: any, more = {}) => { if (list.length < MAX) list.push({ ...nodeRef(n), ...more }); };
  const frame: Box = root.absoluteBoundingBox;
  const skip = new Set<string>(), tapped = new Set<string>();
  const clip = new Map<string, Box>([[root.id, frame]]);
  const words = (n: any) => ({ text: n.characters.slice(0, 80) });
  const outside = (b: Box, of: Box) => b.x < of.x - 1 || b.x + b.width > of.x + of.width + 1;

  const look = (n: any): false => {
    const up = n.parent.id;
    // Layers come outermost first, so what is known about the parent applies to everything in it.
    if (n.visible === false || n.opacity === 0 || skip.has(up)) { skip.add(n.id); return false; }
    const box: Box | null = n.absoluteBoundingBox;
    if (!box) return false;
    const window = clip.get(up) ?? frame;
    clip.set(n.id, n.clipsContent ? box : window);
    if (tapped.has(up)) tapped.add(n.id);
    else if (root.width <= PHONE && n.type !== "TEXT" && (TAPPABLE.test(n.name) || n.reactions?.length)) {
      tapped.add(n.id);
      if (box.width < TAP || box.height < TAP) add(out.small_targets, n);
    }
    if (window === frame && outside(box, frame)) {
      add(out.sticks_out, n);
      if ("children" in n) for (const c of n.children) skip.add(c.id);
    }
    if (n.type !== "TEXT" || !n.characters.trim()) return false;
    out.texts_checked++;
    if (window !== frame && (outside(box, window) || box.y < window.y - 1 || box.y + box.height > window.y + window.height + 1)) add(out.cut_text, n, words(n));
    const size = typeof n.fontSize === "number" ? n.fontSize : null;
    if (size !== null && size < SMALL_TEXT) add(out.small_text, n, { ...words(n), size });
    const own = visible(n.fills).pop();
    if (own?.type !== "SOLID") return false;
    const back = behind(n);
    if (back === "picture") { add(out.text_on_picture, n, words(n)); return false; }
    let alpha = own.opacity ?? 1;
    for (let p = n; p && p.type !== "PAGE"; p = p.parent) alpha *= p.opacity ?? 1;
    const ratio = contrast(over(own.color, alpha, back), back);
    const large = size !== null && (size >= 24 || (size >= 18.66 && n.fontWeight >= 700));
    const needed = large ? 3 : 4.5;
    if (ratio < needed) add(out.low_contrast, n, { ...words(n), ratio, needed, colour: hex(own.color), background: hex(back) });
    return false;
  };
  if ("children" in root) {
    const { complete } = await walk(root, look, { max: 1, ms: 20_000 });
    if (!complete) return { ...out, note: "This is very large, so only part of it was measured. Measure one section at a time." };
  }
  return out;
}
