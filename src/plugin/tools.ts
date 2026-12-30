import type { ToolReply } from "../shared/protocol.ts";
import { describe, nodeRef } from "./describe.ts";
import { helpers, rememberClone } from "./build.ts";
import { layerRef, walk } from "./layers.ts";
import { measure } from "./measure.ts";

async function get(id: string): Promise<any> {
  const n = await figma.getNodeByIdAsync(id);
  if (!n) throw new Error(`Layer ${id} does not exist. It may have been deleted.`);
  return n;
}

const has = (name: string, q?: string) => !q || name.toLowerCase().includes(q.toLowerCase());

/** First free x to the right of the layer, among the things it shares the canvas with. */
export function freeX(box: { x: number; y: number; width: number; height: number }, others: Array<{ x: number; y: number; width: number; height: number }>, gap = 100): number {
  let x = box.x + box.width + gap;
  for (const o of [...others].sort((a, b) => a.x - b.x)) {
    const sameRow = o.y < box.y + box.height && o.y + o.height > box.y;
    if (sameRow && o.x < x + box.width && o.x + o.width > x - gap) x = o.x + o.width + gap;
  }
  return x;
}

function safe(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (value && typeof value === "object" && "id" in value && "type" in value && "parent" in value) return nodeRef(value);
  try {
    return JSON.parse(JSON.stringify(value, (_k, v) => (typeof v === "symbol" ? "mixed" : v)));
  } catch {
    return String(value);
  }
}

const tools: Record<string, (a: any) => Promise<{ value?: unknown; image?: string }>> = {
  async get_selection() {
    return { value: figma.currentPage.selection.map(nodeRef) };
  },
  async read_node({ id, depth = 3 }) {
    const n = await get(id);
    if (n.type === "PAGE") await n.loadAsync();
    return { value: await describe(n, depth) };
  },
  async find_nodes({ query, types, within, limit = 30 }) {
    const root = within ? await get(within) : figma.currentPage;
    if (!("children" in root)) return { value: { total: 0, nodes: [] } };
    if (root.type === "PAGE") await (root as any).loadAsync();
    const { found, complete } = await walk(root, (n) => (!types?.length || types.includes(n.type)) && has(n.name, query), { max: 1000, ms: 20_000 });
    return { value: { total: found.length, ...(complete ? {} : { note: "The page is very large, so there may be more. Search inside one frame with within." }), nodes: found.slice(0, limit).map(nodeRef) } };
  },
  async list_tokens({ query, kind = "all" }) {
    const value: any = {};
    if (kind !== "styles") {
      const cols = await figma.variables.getLocalVariableCollectionsAsync();
      const byId = new Map((await figma.variables.getLocalVariablesAsync()).map((v) => [v.id, v]));
      const show = (v: any) => {
        if (v?.type === "VARIABLE_ALIAS") return `{${byId.get(v.id)?.name ?? v.id}}`;
        return v && typeof v === "object" && "r" in v ? { r: +v.r.toFixed(3), g: +v.g.toFixed(3), b: +v.b.toFixed(3), a: v.a ?? 1 } : v;
      };
      value.variables = cols.map((c) => ({
        collection: c.name,
        items: c.variableIds.map((id) => byId.get(id)).filter((v) => v && has(v.name, query))
          .map((v: any) => ({ id: v.id, name: v.name, type: v.resolvedType, values: Object.fromEntries(c.modes.map((m) => [m.name, show(v.valuesByMode[m.modeId])])) })),
      })).filter((c) => c.items.length);
    }
    if (kind !== "variables") {
      const pick = (list: any[]) => list.filter((s) => has(s.name, query));
      value.styles = {
        text: pick(await figma.getLocalTextStylesAsync()).map((s) => ({ id: s.id, name: s.name, size: s.fontSize, font: `${s.fontName.family} ${s.fontName.style}` })),
        color: pick(await figma.getLocalPaintStylesAsync()).map((s) => ({ id: s.id, name: s.name })),
        effect: pick(await figma.getLocalEffectStylesAsync()).map((s) => ({ id: s.id, name: s.name })),
        grid: pick(await figma.getLocalGridStylesAsync()).map((s) => ({ id: s.id, name: s.name })),
      };
    }
    return { value };
  },
  async clone_frame({ id, name }) {
    const n = await get(id);
    if (!("clone" in n) || !("absoluteTransform" in n)) throw new Error(`${n.type} cannot be duplicated`);
    let page: any = n;
    while (page.type !== "PAGE") page = page.parent;
    await page.loadAsync();
    // Work on the page itself, or in the section that holds the frame.
    let host: any = n.parent;
    while (host.type !== "PAGE" && host.type !== "SECTION") host = host.parent;
    let top: any = n;
    while (top.parent.id !== host.id) top = top.parent;
    const copy = n.clone();
    rememberClone(n, copy);
    host.appendChild(copy);
    copy.name = name || `${n.name} / Mobile`;
    const others = host.children.filter((c: any) => c.id !== copy.id && c.id !== top.id && "width" in c);
    copy.x = freeX({ x: top.x, y: top.y, width: top.width, height: top.height }, others);
    copy.y = top.y;
    if (host.type === "SECTION") host.resizeWithoutConstraints(Math.max(host.width, copy.x + copy.width + 100), Math.max(host.height, copy.y + copy.height + 100));
    figma.viewport.scrollAndZoomIntoView([top, copy]);
    return { value: await describe(copy, 1) };
  },
  async run_figma_code({ code, check_ids = [] }) {
    let value: unknown;
    try {
      value = safe(await (0, eval)(code)(figma, helpers));
    } catch (err: any) {
      throw new Error(`The code failed; earlier lines may already have changed the file. ${err?.message ?? err}`);
    }
    if (!check_ids.length) return { value };
    const after = [];
    for (const id of check_ids) {
      const n: any = await figma.getNodeByIdAsync(id);
      after.push(n ? await describe(n, 1, { left: 40 }) : { id, missing: true });
    }
    return { value: { returned: value ?? null, after } };
  },
  async place_image({ data, layer_id, scale_mode = "FILL" }) {
    const image = figma.createImage(figma.base64Decode(data));
    const value = { imageHash: image.hash, ...(await image.getSizeAsync()) };
    if (!layer_id) return { value };
    const n = await get(layer_id);
    if (!("fills" in n) || n.type === "TEXT") throw new Error(`${n.type} cannot hold a picture. Use a rectangle or a frame.`);
    const fills: any[] = Array.isArray(n.fills) ? n.fills : [];
    const paint = { type: "IMAGE", imageHash: image.hash, scaleMode: scale_mode };
    const at = fills.findIndex((f) => f.type === "IMAGE");
    n.fills = at < 0 ? [paint] : fills.map((f, i) => (i === at ? paint : f));
    return { value: { ...value, layer: nodeRef(n) } };
  },
  async measure({ id }) {
    const n = await get(id);
    if (!("absoluteBoundingBox" in n)) throw new Error(`${n.type} cannot be measured. Use a frame or section.`);
    return { value: await measure(n) };
  },
  /** The bridge keeps the list; this only says which layers it is about. */
  async show_points({ ids }) {
    const value = [];
    for (const id of ids) {
      const n: any = await figma.getNodeByIdAsync(id);
      value.push(n && n.type !== "PAGE" ? layerRef(n) : null);
    }
    return { value };
  },
  async screenshot({ id }) {
    const n = await get(id);
    if (!("exportAsync" in n)) throw new Error(`${n.type} cannot be exported`);
    if (n.visible === false) throw new Error("The layer is hidden, so there is nothing to capture");
    const scale = Math.min(2, 1500 / Math.max(n.width, n.height));
    const bytes = await n.exportAsync({ format: "PNG", constraint: { type: "SCALE", value: scale } });
    return { image: figma.base64Encode(bytes), value: { width: n.width, height: n.height, scale: Math.round(scale * 100) / 100 } };
  },
};

export async function runTool(name: string, args: Record<string, unknown>): Promise<ToolReply> {
  try {
    if (!Object.prototype.hasOwnProperty.call(tools, name)) throw new Error(`Unknown tool ${name}`);
    const r = await tools[name]!(args);
    return { ok: true, value: r.value, ...(r.image ? { image: r.image } : {}) };
  } catch (err: any) {
    return { ok: false, error: String(err?.message ?? err) };
  }
}
