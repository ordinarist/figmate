// Helpers offered to Claude's code as "helpers".
type Sizing = "FIXED" | "HUG" | "FILL";
interface Saved { node: any; h: Sizing; v: Sizing; w: number; ht: number }

const save = (node: any): Saved => ({ node, h: node.layoutSizingHorizontal, v: node.layoutSizingVertical, w: node.width, ht: node.height });

function restore(s: Saved) {
  // An impossible combination is skipped; check_ids shows the real result.
  try { s.node.layoutSizingHorizontal = s.h; } catch {}
  try { s.node.layoutSizingVertical = s.v; } catch {}
  if (s.h !== "FIXED" && s.v !== "FIXED") return;
  try {
    s.node.resize(s.h === "FIXED" ? s.w : s.node.width, s.v === "FIXED" ? s.ht : s.node.height);
    // resize() can turn the other axis into FIXED.
    if (s.h !== "FIXED") s.node.layoutSizingHorizontal = s.h;
    if (s.v !== "FIXED") s.node.layoutSizingVertical = s.v;
  } catch {}
}

/**
 * Figma stores sizing per primary/counter axis, so changing layoutMode silently
 * swaps Hug/Fixed/Fill between width and height. Keep them as the designer sees them.
 */
export function setDirection(frame: any, mode: "HORIZONTAL" | "VERTICAL") {
  if (!("layoutMode" in frame)) throw new Error(`${frame.type} has no auto layout`);
  if (frame.layoutMode === mode) return;
  if (frame.layoutMode !== "HORIZONTAL" && frame.layoutMode !== "VERTICAL") {
    const { width, height } = frame;
    frame.layoutMode = mode;
    frame.layoutSizingHorizontal = "FIXED";
    frame.layoutSizingVertical = "FIXED";
    frame.resize(width, height);
    return;
  }
  const own = save(frame);
  const children = frame.children.filter((c: any) => "layoutSizingHorizontal" in c && c.layoutPositioning !== "ABSOLUTE").map(save);
  if (mode === "VERTICAL" && frame.layoutWrap === "WRAP") frame.layoutWrap = "NO_WRAP";
  frame.layoutMode = mode;
  restore(own);
  children.forEach(restore);
}

export async function loadFonts(node: any) {
  if (node.type !== "TEXT") throw new Error(`${node.type} is not a text layer`);
  if (node.hasMissingFont) throw new Error(`Missing font in "${node.name}": this text cannot be edited on this computer`);
  const fonts: any[] = node.characters.length ? node.getRangeAllFontNames(0, node.characters.length) : [node.fontName];
  await Promise.all(fonts.map((f) => figma.loadFontAsync(f)));
}
