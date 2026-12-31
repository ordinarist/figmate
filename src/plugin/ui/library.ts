// The library: pictures and documents of this Figma file, for all its chats.
import type { LibraryItem, ToBridge } from "../../shared/protocol.ts";
import { fold } from "../fold.ts";
import { h } from "./dom.ts";
import { badge, uploadRow, type Upload, type uploader } from "./files.ts";
import { icon } from "./icons.ts";

const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

export function libraryPanel(root: HTMLElement, up: ReturnType<typeof uploader>, on: { send: (m: ToBridge) => void; attach: (items: LibraryItem[]) => void }) {
  let items: LibraryItem[] = [], coming: Upload[] = [], open = false, asking = false;
  const chosen = new Set<number>(), asked = new Set<number>(), thumbs = new Map<number, string>();
  const search = h("input", { type: "search", placeholder: "Search…", "aria-label": "Search the library", oninput: () => draw() });
  const browse = h("input", { type: "file", multiple: true, hidden: true, accept: document.getElementById("browse")!.getAttribute("accept"), onchange: () => { take([...browse.files!]); browse.value = ""; } });
  const rows = h("div", { class: "coming" }), grid = h("div", { class: "grid" }), bar = h("div", { class: "bar" });
  root.append(h("div", { class: "top" }, h("button", { class: "primary", onclick: () => browse.click() }, "Add files"), browse, search), rows, grid, bar);

  function take(files: File[]) { coming.push(...up.add(files)); draw(); }
  const picked = () => items.filter((i) => chosen.has(i.number));

  function tile(i: LibraryItem) {
    const about = [i.name, i.kind === "image" ? `${i.width} × ${i.height}` : i.pages ? `${i.pages} pages` : "", size(i.bytes), ...(i.notes ?? [])].filter(Boolean).join(" · ");
    const src = thumbs.get(i.number);
    return h("button", { class: "tile", "data-number": i.number, "data-tip": about, "aria-label": i.name, "aria-pressed": String(chosen.has(i.number)), onclick: () => { if (!chosen.delete(i.number)) chosen.add(i.number); asking = false; draw(); } },
      h("span", { class: "face" }, i.kind !== "image" ? badge(i.kind) : src ? h("img", { src, alt: "" }) : null), h("span", { class: "name" }, i.name));
  }
  function draw() {
    coming = coming.filter((u) => u.state !== "ready");
    if (!open) return;
    const missing = items.filter((i) => i.kind === "image" && !asked.has(i.number)).map((i) => i.number);
    if (missing.length) { for (const n of missing) asked.add(n); on.send({ type: "library_thumbs", numbers: missing }); }
    const bad = coming.filter((u) => u.state === "bad"), waiting = coming.length - bad.length;
    rows.hidden = !coming.length;
    rows.replaceChildren(...(waiting ? [h("small", { role: "status" }, `Adding ${waiting} file${waiting === 1 ? "" : "s"}…`)] : []), ...bad.map((u) => uploadRow(u, () => { coming = coming.filter((o) => o !== u); draw(); }, "Dismiss")));
    const q = fold(search.value.trim());
    const shown = items.filter((i) => fold(i.name).includes(q));
    const focus = (document.activeElement as HTMLElement | null)?.dataset?.number, scroll = grid.scrollTop;
    grid.replaceChildren(...(shown.length ? shown.map(tile) : [h("p", { class: "none" }, items.length ? "Nothing matches." : "Drop logos, photos, PDF, Word or Excel files here. Every chat in this Figma file can use them. Claude sees only their names until it needs one.")]));
    grid.scrollTop = scroll;
    if (focus) grid.querySelector<HTMLElement>(`[data-number="${focus}"]`)?.focus();
    const n = chosen.size;
    bar.hidden = !n;
    const what = n === 1 ? `“${picked()[0]?.name}”` : `${n} files`;
    bar.replaceChildren(...(asking
      ? [h("span", { class: "ask" }, `Delete ${what}? The design keeps what is already in it.`), h("button", { class: "danger", onclick: () => { on.send({ type: "library_delete", numbers: [...chosen] }); chosen.clear(); asking = false; draw(); } }, "Delete"), h("button", { onclick: () => { asking = false; draw(); } }, "Cancel")]
      : [h("span", { class: "ask" }, `${n} selected`), h("button", { class: "act delete", tip: "Delete from the library", onclick: () => { asking = true; draw(); } }, icon("trash")), h("button", { onclick: () => { chosen.clear(); draw(); } }, "Clear"), h("button", { class: "primary", onclick: () => { on.attach(picked()); chosen.clear(); draw(); } }, "Attach")]));
  }
  return {
    draw, take,
    thumb: (n: number) => thumbs.get(n),
    update(next: LibraryItem[]) {
      items = next;
      for (const n of chosen) if (!items.some((i) => i.number === n)) chosen.delete(n);
      draw();
    },
    gotThumb(n: number, data: string) {
      thumbs.set(n, data);
      grid.querySelector(`[data-number="${n}"] .face`)?.replaceChildren(h("img", { src: data, alt: "" }));
    },
    /** Pictures asked for while the bridge was away are asked for again. */
    reconnected() { for (const n of asked) if (!thumbs.has(n)) asked.delete(n); },
    show(now: boolean) { if (open === now) return; open = now; if (now) draw(); else { chosen.clear(); asking = false; search.value = ""; } },
  };
}
