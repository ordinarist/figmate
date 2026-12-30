// Documents attached to the message: each is read by the bridge first, so problems show before sending.
import type { ChatFile, FileKind, ToUi } from "../../shared/protocol.ts";
import { base64 } from "./images.ts";
import { h } from "./dom.ts";
import { icon } from "./icons.ts";

export interface Attached { id: string; file: File; state: "checking" | "ready" | "bad"; kind?: FileKind; pages?: number | null; notes: string[] }

const MAX = 5;
const MAX_BYTES = 20 * 1024 * 1024;
const BADGE: Record<FileKind, string> = { pdf: "PDF", word: "DOC", excel: "XLS", text: "TXT" };
const guess = (name: string): FileKind => (/\.pdf$/i.test(name) ? "pdf" : /\.docx?$/i.test(name) ? "word" : /\.xlsx?$/i.test(name) ? "excel" : "text");

const badge = (kind: FileKind) => h("i", { class: `badge ${kind}`, "aria-hidden": "true" }, BADGE[kind]);
/** A document in a message that was sent. */
export const fileChip = (f: ChatFile | Attached) => {
  const name = "file" in f ? f.file.name : f.name;
  return h("span", { class: "file-chip", "data-tip": name }, badge(f.kind ?? guess(name)), h("span", {}, name));
};

export function fileTray(root: HTMLElement, on: { change: () => void; error: (text: string) => void; check: (id: string, name: string, data: string) => void; drop: (id: string) => void }) {
  let files: Attached[] = [];
  const draw = () => {
    root.hidden = !files.length;
    // What holds the message back comes first, where it cannot be missed.
    const order = [...files].sort((a, b) => Number(b.state === "bad") - Number(a.state === "bad"));
    root.replaceChildren(...order.map((f) => h("div", { class: `file ${f.state}` },
      badge(f.kind ?? guess(f.file.name)),
      h("div", { class: "about" },
        h("div", { class: "line" }, h("span", { class: "name", "data-tip": f.file.name }, f.file.name), h("small", {}, f.state === "checking" ? "Checking…" : f.state === "bad" ? "Not attached" : f.pages ? `${f.pages} page${f.pages === 1 ? "" : "s"}` : "Ready")),
        ...f.notes.map((n) => h("p", {}, n))),
      h("button", { class: "icon", tip: "Remove file", "aria-label": `Remove ${f.file.name}`, onclick: () => { files = files.filter((o) => o !== f); on.drop(f.id); draw(); } }, icon("close")))));
    on.change();
  };
  const check = (f: Attached) => {
    f.id = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
    Object.assign(f, { state: "checking", notes: [] });
    const { id } = f;
    void base64(f.file).then((data) => { if (f.id === id) on.check(id, f.file.name, data); }, () => { Object.assign(f, { state: "bad", notes: ["This file could not be read."] }); draw(); });
  };
  root.hidden = true;
  return {
    get: () => files,
    busy: () => files.some((f) => f.state !== "ready"),
    take(list: File[]) {
      for (const file of list) {
        if (files.length >= MAX) { on.error(`You can attach up to ${MAX} files per message.`); break; }
        const f: Attached = { id: "", file, state: "checking", notes: [] };
        if (file.size > MAX_BYTES) Object.assign(f, { state: "bad", notes: ["This file is larger than 20 MB."] });
        else if (!file.size) Object.assign(f, { state: "bad", notes: ["This file is empty."] });
        else check(f);
        files.push(f);
      }
      draw();
    },
    checked(m: Extract<ToUi, { type: "file_checked" }>) {
      const f = files.find((o) => o.id === m.id);
      if (!f) return;
      Object.assign(f, m.error !== undefined ? { state: "bad", notes: [m.error] } : { state: "ready", kind: m.kind, pages: m.pages, notes: m.notes });
      draw();
    },
    clear() { files = []; draw(); },
    /** Reads them all again: after a message was not taken, or when the bridge restarted and forgot them. */
    again(next = files) {
      files = next;
      for (const f of files) if (f.state !== "bad") { if (f.id) on.drop(f.id); check(f); }
      draw();
    },
  };
}
