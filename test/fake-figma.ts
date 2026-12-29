// A very small stand-in for Figma: enough to model auto-layout sizing axes.
let seq = 0;
export class FakeNode {
  id = `1:${++seq}`; children: FakeNode[] = []; parent: any = null; visible = true; opacity = 1;
  x = 0; y = 0; width = 100; height = 100; layoutPositioning = "AUTO"; layoutWrap = "NO_WRAP";
  paddingTop = 0; paddingRight = 0; paddingBottom = 0; paddingLeft = 0; itemSpacing = 0;
  primaryAxisAlignItems = "MIN"; counterAxisAlignItems = "MIN"; fills: any[] = []; layoutMode = "NONE";
  absoluteTransform = []; name: string; type: string;
  primary = "FIXED"; counter = "FIXED"; grow = 0; stretch = false; // how Figma really stores sizing
  constructor(type: string, name: string, props: Record<string, unknown> = {}) { this.type = type; this.name = name; Object.assign(this, props); }
  private axis(horizontal: boolean) { return (this.layoutMode === "HORIZONTAL") === horizontal ? "primary" : "counter"; }
  private get(h: boolean) {
    const p = this.parent;
    if (p && p.layoutMode !== "NONE" && p.layoutMode) {
      const along = (p.layoutMode === "HORIZONTAL") === h;
      if (along ? this.grow === 1 : this.stretch) return "FILL";
    }
    return this.layoutMode !== "NONE" && this[this.axis(h)] === "AUTO" ? "HUG" : "FIXED";
  }
  private set(h: boolean, v: string) {
    const p = this.parent;
    const along = p && (p.layoutMode === "HORIZONTAL") === h;
    if (v === "FILL" && !(p && p.layoutMode && p.layoutMode !== "NONE")) throw new Error("FILL needs an auto-layout parent");
    if (along) this.grow = v === "FILL" ? 1 : 0; else this.stretch = v === "FILL";
    if (this.layoutMode !== "NONE") this[this.axis(h)] = v === "HUG" ? "AUTO" : "FIXED";
  }
  get layoutSizingHorizontal() { return this.get(true); } set layoutSizingHorizontal(v: string) { this.set(true, v); }
  get layoutSizingVertical() { return this.get(false); } set layoutSizingVertical(v: string) { this.set(false, v); }
  get primaryAxisSizingMode() { return this.primary; } set primaryAxisSizingMode(v: string) { this.primary = v; }
  get counterAxisSizingMode() { return this.counter; } set counterAxisSizingMode(v: string) { this.counter = v; }
  get absoluteBoundingBox(): any { const p = this.parent?.absoluteBoundingBox ?? { x: 0, y: 0 }; return this.type === "PAGE" ? undefined : { x: p.x + this.x, y: p.y + this.y, width: this.width, height: this.height }; }
  insertChild(i: number, c: FakeNode) { this.appendChild(c); this.children.pop(); this.children.splice(i, 0, c); }
  resize(w: number, h: number) { this.width = w; this.height = h; }
  appendChild(c: FakeNode) { if (c.parent) c.parent.children = c.parent.children.filter((o: FakeNode) => o !== c); c.parent = this; this.children.push(c); }
  clone(): FakeNode {
    const { id: _i, children, parent: _p, ...rest } = this as any;
    const c = new FakeNode(this.type, this.name, { ...rest });
    for (const k of children) c.appendChild(k.clone());
    return c;
  }
  findAll(f: (n: FakeNode) => boolean): FakeNode[] { return this.children.flatMap((c) => [...(f(c) ? [c] : []), ...c.findAll(f)]); }
  async loadAsync() {}
  async exportAsync() { return Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"); }
}

export function installFigma() {
  const page = new FakeNode("PAGE", "Page 1");
  const all = () => [page, ...page.findAll(() => true)];
  const empty = async () => [];
  const data: Record<string, string> = {};
  const figma = {
    root: { name: "File", getPluginData: (k: string) => data[k] ?? "", setPluginData: (k: string, v: string) => { data[k] = v; } },
    createFrame: () => { const f = new FakeNode("FRAME", "Frame"); page.appendChild(f); return f; },
    loadFontAsync: async () => {},
    mixed: Symbol("mixed"), currentPage: Object.assign(page, { selection: [] as FakeNode[] }),
    getNodeByIdAsync: async (id: string) => all().find((n) => n.id === id) ?? null,
    getStyleByIdAsync: async () => null, viewport: { scrollAndZoomIntoView() {} },
    base64Encode: (b: Uint8Array) => Buffer.from(b).toString("base64"),
    variables: { getLocalVariableCollectionsAsync: empty, getLocalVariablesAsync: empty, getVariableByIdAsync: async () => null },
    getLocalTextStylesAsync: empty, getLocalPaintStylesAsync: empty, getLocalEffectStylesAsync: empty, getLocalGridStylesAsync: empty,
  };
  (globalThis as any).figma = figma;
  const hero = new FakeNode("FRAME", "Hero", { width: 1440, height: 600, layoutMode: "HORIZONTAL", itemSpacing: 80, paddingLeft: 120, paddingRight: 120 });
  page.appendChild(hero);
  hero.layoutSizingHorizontal = "FIXED"; hero.layoutSizingVertical = "HUG";
  for (const name of ["Left column", "Right column"]) {
    const col = new FakeNode("FRAME", name, { width: 560, height: 400, layoutMode: "VERTICAL" });
    hero.appendChild(col);
    col.layoutSizingHorizontal = "FILL"; col.layoutSizingVertical = "HUG";
  }
  return { figma, page, hero };
}
