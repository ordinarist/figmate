// Building blocks offered to Claude's code as "helpers", so it does not write them again in every call.
import { loadFonts, setDirection } from "./layout.ts";

interface FrameOptions { parent?: any; gap?: number; padding?: number | [number, number, number, number]; fillWidth?: boolean; align?: string; cross?: string }
interface TextOptions { parent?: any; size?: number; fillWidth?: boolean; align?: string }

function frame(name: string, direction: "HORIZONTAL" | "VERTICAL", o: FrameOptions = {}): FrameNode {
  const f: any = figma.createFrame();
  f.name = name;
  f.fills = [];
  f.clipsContent = false;
  f.layoutMode = direction;
  f.primaryAxisSizingMode = "AUTO";
  f.counterAxisSizingMode = "AUTO";
  f.itemSpacing = o.gap ?? 0;
  const p = o.padding ?? 0;
  [f.paddingTop, f.paddingRight, f.paddingBottom, f.paddingLeft] = Array.isArray(p) ? p : [p, p, p, p];
  if (o.align) f.primaryAxisAlignItems = o.align;
  if (o.cross) f.counterAxisAlignItems = o.cross;
  if (o.parent) o.parent.appendChild(f);
  if (o.fillWidth) f.layoutSizingHorizontal = "FILL";
  return f;
}

async function text(node: any, o: TextOptions = {}): Promise<TextNode> {
  await loadFonts(node);
  if (o.size) node.fontSize = o.size;
  if (o.align) node.textAlignHorizontal = o.align;
  if (o.parent) o.parent.appendChild(node);
  if (o.fillWidth) {
    node.textAutoResize = "HEIGHT";
    node.layoutSizingHorizontal = "FILL";
  }
  return node;
}

/** Puts a layer at x, y inside parent, outside the auto-layout flow. Works for rotated layers too. */
function place(parent: any, node: any, x: number, y: number, index?: number): void {
  if (index === undefined) parent.appendChild(node);
  else parent.insertChild(index, node);
  if (parent.layoutMode && parent.layoutMode !== "NONE") node.layoutPositioning = "ABSOLUTE";
  const box = node.absoluteBoundingBox;
  const host = parent.type === "PAGE" ? { x: 0, y: 0 } : parent.absoluteBoundingBox;
  node.x += x - (box.x - host.x);
  node.y += y - (box.y - host.y);
}

const copies = new Map<string, string>();

/** Remembers which copied layer belongs to which original. Called by clone_frame. */
export function rememberClone(original: any, copy: any): void {
  copies.set(original.id, copy.id);
  (original.children ?? []).forEach((c: any, i: number) => { if (copy.children?.[i]) rememberClone(c, copy.children[i]); });
}

async function cloneOf(originalId: string): Promise<SceneNode> {
  const id = copies.get(originalId);
  if (!id) throw new Error(`clone_frame has not copied layer ${originalId} since the plugin was opened. Read the copy with read_node instead.`);
  const node = await figma.getNodeByIdAsync(id);
  if (!node) throw new Error(`The copy of layer ${originalId} was deleted.`);
  return node as SceneNode;
}

export const helpers = { loadFonts, setDirection, frame, text, place, cloneOf };
