type Props = Record<string, unknown> & { /** Tooltip, also the accessible name unless aria-label is given */ tip?: string; class?: string; onclick?: (e: MouseEvent) => void };

export const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Creates an element. Strings become text, never HTML; falsy children are skipped, so "count && el" works. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Array<Node | string | number | null | undefined | false>): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") el.className = String(v);
    else if (k === "tip") { el.dataset.tip = String(v); if (!props["aria-label"]) el.setAttribute("aria-label", String(v)); }
    else if (k.startsWith("on")) (el as any)[k] = v;
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  el.append(...children.filter((c): c is Node | string => !!c && typeof c !== "number"));
  return el;
}

/** The clipboard API is often blocked inside Figma's iframe, so fall back to a hidden selection. */
export async function copy(text: string): Promise<boolean> {
  const box = h("textarea", { class: "offscreen", "aria-hidden": "true" });
  box.value = text;
  document.body.append(box);
  box.select();
  const done = document.execCommand("copy");
  box.remove();
  return done || navigator.clipboard?.writeText(text).then(() => true, () => false) || false;
}
