// Files on their way to the library, and those attached to the message.
import { MAX_FILE_BYTES, MAX_FILES, MAX_IMAGES, type ChatFile, type FileKind, type LibraryItem, type ToBridge, type ToUi } from "../../shared/protocol.ts";
import { h } from "./dom.ts";
import { icon } from "./icons.ts";
import { base64, prepare } from "./images.ts";

export interface Upload { id: string; name: string; image: boolean; file?: File; state: "waiting" | "ready" | "bad"; notes: string[]; thumb?: string; item?: LibraryItem }

const PICTURES = ["image/png", "image/jpeg", "image/webp"];
const BADGE: Record<FileKind, string> = { pdf: "PDF", word: "DOC", excel: "XLS", text: "TXT" };
const guess = (name: string): FileKind => (/\.pdf$/i.test(name) ? "pdf" : /\.docx?$/i.test(name) ? "word" : /\.xlsx?$/i.test(name) ? "excel" : "text");

export const badge = (kind: FileKind) => h("i", { class: `badge ${kind}`, "aria-hidden": "true" }, BADGE[kind]);
/** A document in a message that was sent. */
export const fileChip = (f: ChatFile) => h("span", { class: "file-chip", "data-tip": f.name }, badge(f.kind), h("span", {}, f.name));
const kindOf = (u: Upload): FileKind | null => (u.image ? null : u.item && u.item.kind !== "image" ? u.item.kind : guess(u.name));
const pages = (n: number) => `${n} page${n === 1 ? "" : "s"}`;

export const uploadRow = (u: Upload, remove: () => void, tip: string) => {
  const kind = kindOf(u);
  return h("div", { class: `file ${u.state}` }, kind ? badge(kind) : h("i", { class: "badge", "aria-hidden": "true" }, "IMG"),
    h("div", { class: "about" },
      h("div", { class: "line" }, h("span", { class: "name", "data-tip": u.name }, u.name), h("small", {}, u.state === "waiting" ? "Checking…" : u.state === "bad" ? "Not added" : u.item?.pages ? pages(u.item.pages) : "Ready")),
      ...u.notes.map((n) => h("p", {}, n))),
    h("button", { class: "icon", tip, "aria-label": `Remove ${u.name}`, onclick: remove }, icon("close")));
};

/** Sends files to the bridge one by one: twenty large pictures at once would fill the memory. */
export function uploader(on: { send: (m: ToBridge) => void; change: () => void }) {
  const queue: Upload[] = [];
  let current: Upload | null = null, message: ToBridge | null = null;
  const settle = (u: Upload, result: Partial<Upload>) => {
    Object.assign(u, result, { file: undefined });
    current = message = null;
    on.change();
    void next();
  };
  async function next() {
    const u = current ? undefined : queue.shift();
    if (!u) return;
    current = u;
    try {
      const image = u.image ? await prepare(u.file!) : undefined;
      message = { type: "library_add", id: u.id, name: u.name, ...(image ? { image } : { data: await base64(u.file!) }) };
      u.thumb = image?.thumb;
      on.change();
      on.send(message);
    } catch {
      settle(u, { state: "bad", notes: [`This ${u.image ? "image" : "file"} could not be read.`] });
    }
  }
  return {
    add(files: File[]): Upload[] {
      const made = files.map((file): Upload => {
        const image = file.type.startsWith("image/");
        const why = image && !PICTURES.includes(file.type) ? "Only PNG, JPEG and WebP images can be used." : !file.size ? "This file is empty." : !image && file.size > MAX_FILE_BYTES ? "This file is larger than 20 MB." : null;
        const u: Upload = { id: crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`, name: file.name === "image.png" ? "Pasted image.png" : file.name, image, file, state: why ? "bad" : "waiting", notes: why ? [why] : [] };
        if (!why) queue.push(u);
        return u;
      });
      void next();
      return made;
    },
    added(m: Extract<ToUi, { type: "library_added" }>) {
      if (current?.id !== m.id) return;
      settle(current, m.error !== undefined ? { state: "bad", notes: [m.error] } : { state: "ready", item: m.item, notes: m.item.notes ?? [] });
    },
    /** Not needed any more, if its turn has not come yet. */
    forget(u: Upload) { const i = queue.indexOf(u); if (i >= 0) queue.splice(i, 1); },
    /** The bridge came back and may not have got the last one. */
    reconnected() { if (message) on.send(message); },
  };
}

/** What is attached to the message. Everything in it is in the library, or on its way there. */
export function tray(shots: HTMLElement, rows: HTMLElement, up: ReturnType<typeof uploader>, on: { change: () => void; error: (text: string) => void }) {
  let list: Upload[] = [];
  const drop = (u: Upload) => { list = list.filter((o) => o !== u); up.forget(u); draw(); };
  function draw() {
    // What holds the message back comes first, where it cannot be missed.
    const other = list.filter((u) => !u.image || u.state === "bad").sort((a, b) => Number(b.state === "bad") - Number(a.state === "bad"));
    const pictures = list.filter((u) => !other.includes(u));
    shots.hidden = !pictures.length;
    rows.hidden = !other.length;
    shots.replaceChildren(...pictures.map((u) => h("span", { class: `shot ${u.state}`, "data-tip": u.name }, u.thumb ? h("img", { src: u.thumb, alt: u.name }) : h("i", { class: "blank" }),
      h("button", { class: "icon", tip: "Remove from message", "aria-label": `Remove ${u.name}`, onclick: () => drop(u) }, icon("close")))));
    rows.replaceChildren(...other.map((u) => uploadRow(u, () => drop(u), "Remove from message")));
    on.change();
  }
  /** As many as still fit; says so when some do not. */
  const room = <T>(all: T[], isImage: (t: T) => boolean) => {
    let images = MAX_IMAGES - list.filter((u) => u.image).length, files = MAX_FILES - list.filter((u) => !u.image).length;
    const fit = all.filter((t) => (isImage(t) ? images-- > 0 : files-- > 0));
    if (fit.length < all.length) on.error(`One message takes up to ${MAX_IMAGES} images and ${MAX_FILES} files. Put the others in the Library: Claude can use them from there.`);
    return fit;
  };
  shots.hidden = rows.hidden = true;
  return {
    draw,
    get: () => list,
    busy: () => list.some((u) => u.state !== "ready"),
    take(files: File[]) { list.push(...up.add(room(files, (f) => f.type.startsWith("image/")))); draw(); },
    attach(items: LibraryItem[], thumb: (number: number) => string | undefined) {
      const fresh = items.filter((i) => !list.some((u) => u.item?.number === i.number));
      list.push(...room(fresh, (i) => i.kind === "image").map((item): Upload => ({ id: String(item.number), name: item.name, image: item.kind === "image", state: "ready", item, notes: item.notes ?? [], thumb: thumb(item.number) })));
      draw();
    },
    set(next: Upload[]) { list = next; draw(); },
  };
}
