// A compact, readable description of layers for Claude.
const round = (n: number) => Math.round(n * 100) / 100;
const val = (v: any) => (v === figma.mixed ? "mixed" : v);
export const hex = (c: any) => "#" + [c.r, c.g, c.b].map((x: number) => Math.round(x * 255).toString(16).padStart(2, "0")).join("");

export const nodeRef = (n: any) => ({ id: n.id, name: n.name, type: n.type, ...("width" in n ? { width: round(n.width), height: round(n.height) } : {}) });

function paints(p: any): any {
  if (p === figma.mixed) return "mixed";
  return p.filter((x: any) => x.visible !== false).map((x: any) => {
    const alpha = x.opacity !== undefined && x.opacity < 1 ? ` ${Math.round(x.opacity * 100)}%` : "";
    if (x.type === "SOLID") return hex(x.color) + alpha;
    return x.type === "IMAGE" ? `IMAGE ${x.scaleMode}${alpha}` : x.type + alpha;
  });
}

async function names(node: any) {
  const out: Record<string, string> = {};
  for (const [prop, alias] of Object.entries<any>(node.boundVariables ?? {})) {
    const list = Array.isArray(alias) ? alias : [alias];
    const found: string[] = [];
    for (const a of list) if (a?.id) found.push((await figma.variables.getVariableByIdAsync(a.id))?.name ?? a.id);
    if (found.length) out[prop] = found.join(", ");
  }
  return out;
}

async function styles(node: any) {
  const out: Record<string, string> = {};
  for (const prop of ["textStyleId", "fillStyleId", "strokeStyleId", "effectStyleId"]) {
    const id = node[prop];
    if (typeof id === "string" && id) out[prop.replace("StyleId", "")] = (await figma.getStyleByIdAsync(id))?.name ?? id;
  }
  return out;
}

export async function describe(n: any, depth: number, budget = { left: 300 }): Promise<any> {
  budget.left--;
  const o: any = nodeRef(n);
  if ("x" in n) Object.assign(o, { x: round(n.x), y: round(n.y) });
  if (n.visible === false) o.hidden = true;
  if ("opacity" in n && n.opacity < 1) o.opacity = round(n.opacity);
  if ("layoutMode" in n && n.layoutMode !== "NONE") {
    o.layout = {
      mode: n.layoutMode,
      padding: [n.paddingTop, n.paddingRight, n.paddingBottom, n.paddingLeft],
      ...(n.layoutMode === "GRID"
        ? { columns: n.gridColumnCount, rows: n.gridRowCount, columnGap: n.gridColumnGap, rowGap: n.gridRowGap }
        : { gap: n.itemSpacing, align: n.primaryAxisAlignItems, cross: n.counterAxisAlignItems, ...(n.layoutWrap === "WRAP" ? { wrap: true, rowGap: n.counterAxisSpacing } : {}) }),
    };
  }
  const inLayout = n.parent && "layoutMode" in n.parent && n.parent.layoutMode !== "NONE";
  if ("layoutSizingHorizontal" in n && (inLayout || o.layout)) o.sizing = `${n.layoutSizingHorizontal} x ${n.layoutSizingVertical}`;
  if (inLayout && n.layoutPositioning === "ABSOLUTE") o.absolute = true;
  if (!inLayout && "constraints" in n) o.constraints = `${n.constraints.horizontal}/${n.constraints.vertical}`;
  for (const k of ["minWidth", "maxWidth", "minHeight", "maxHeight"]) if (n[k] != null) o[k] = n[k];
  if (n.clipsContent && n.type !== "TEXT") o.clips = true;
  if (n.type === "TEXT") {
    const font = val(n.fontName);
    const lh = val(n.lineHeight);
    o.text = n.characters.length > 200 ? `${n.characters.slice(0, 200)}… (${n.characters.length})` : n.characters;
    o.font = [typeof font === "string" ? font : `${font.family} ${font.style}`, val(n.fontSize), typeof lh === "string" || lh.unit === "AUTO" ? "line auto" : `line ${round(lh.value)}${lh.unit === "PERCENT" ? "%" : ""}`].join(", ");
    o.textAlign = n.textAlignHorizontal;
    o.autoResize = n.textAutoResize;
    if (n.hasMissingFont) o.missingFont = true;
  }
  if ("fills" in n) { const f = paints(n.fills); if (f.length) o.fills = f; }
  if ("strokes" in n && n.strokes.length) o.strokes = paints(n.strokes);
  if ("cornerRadius" in n && n.cornerRadius !== 0) o.radius = val(n.cornerRadius);
  const vars = await names(n);
  if (Object.keys(vars).length) o.variables = vars;
  const st = await styles(n);
  if (Object.keys(st).length) o.styles = st;
  if (n.type === "INSTANCE") {
    const main = await n.getMainComponentAsync();
    if (main) o.component = main.parent?.type === "COMPONENT_SET" ? `${main.parent.name} (${main.name})` : main.name;
  }
  if ("children" in n && n.children.length) {
    if (depth <= 0 || budget.left <= 0) o.childCount = n.children.length;
    else {
      o.children = [];
      for (const c of n.children) {
        if (budget.left <= 0) { o.notShown = n.children.length - o.children.length; break; }
        o.children.push(await describe(c, depth - 1, budget));
      }
    }
  }
  return o;
}
