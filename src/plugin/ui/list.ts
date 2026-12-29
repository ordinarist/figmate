// The list of chats in this file.
import type { ChatInfo } from "../../shared/protocol.ts";
import { fold } from "../fold.ts";
import { h } from "./dom.ts";
import { icon } from "./icons.ts";
import { ago } from "./text.ts";

export function chatList(root: HTMLElement, on: { open: (id: string) => void; rename: (id: string, title: string) => void; remove: (id: string) => void; notes: () => void }) {
  let items: ChatInfo[] = [], running: string | null = null, current: string | null = null;
  let editing: { id: string; mode: "rename" | "delete" } | null = null;
  const search = h("input", { type: "search", placeholder: "Search chats…", "aria-label": "Search chats", oninput: () => draw() });
  const list = h("div", { class: "rows" });
  root.append(search, list, h("button", { class: "to-notes", onclick: on.notes }, icon("customize"), "Customize"));

  const edit = (id: string, mode: "rename" | "delete") => { editing = { id, mode }; draw(); };
  const done = () => { editing = null; draw(); };

  function row(c: ChatInfo): HTMLElement {
    if (editing?.id === c.id && editing.mode === "rename") {
      const input = h("input", { value: c.title, maxlength: 80, "aria-label": "Chat name" });
      const save = () => { if (input.value.trim() && input.value.trim() !== c.title) on.rename(c.id, input.value); done(); };
      input.onkeydown = (e) => { if (e.isComposing) { e.stopPropagation(); return; } if (e.key === "Enter") save(); if (e.key === "Escape") { e.stopPropagation(); done(); } };
      return h("div", { class: "row edit" }, input, h("button", { class: "primary", onclick: save }, "Save"), h("button", { onclick: done }, "Cancel"));
    }
    if (editing?.id === c.id) {
      return h("div", { class: "row edit" }, h("span", { class: "ask" }, `Delete “${c.title}”?`),
        h("button", { class: "danger", onclick: () => { on.remove(c.id); done(); } }, "Delete"), h("button", { onclick: done }, "Cancel"));
    }
    return h("div", { class: c.id === current ? "row current" : "row" },
      h("button", { class: "open", "aria-current": c.id === current && "true", onclick: () => on.open(c.id) },
        h("span", { class: "title" }, c.title), h("span", { class: "when" }, c.id === running ? "● running" : ago(c.updatedAt))),
      h("button", { class: "act", tip: "Rename chat", "aria-label": `Rename ${c.title}`, onclick: () => edit(c.id, "rename") }, icon("edit"), h("span", {}, "Rename")),
      h("button", { class: "act delete", tip: "Delete chat", "aria-label": `Delete ${c.title}`, disabled: c.id === running, onclick: () => edit(c.id, "delete") }, icon("trash"), h("span", {}, "Delete")));
  }

  function draw() {
    const q = fold(search.value.trim());
    const shown = items.filter((c) => fold(c.title).includes(q));
    list.replaceChildren(...(shown.length ? shown.map(row) : [h("p", { class: "none" }, items.length ? "No chat matches." : "No chats in this file yet.")]));
    list.querySelector<HTMLInputElement>(".edit input")?.select();
  }

  return {
    update(next: { items: ChatInfo[]; running: string | null; current: string | null }) {
      ({ items, running, current } = next);
      // Do not wipe a name the user is typing.
      if (!editing || !items.some((c) => c.id === editing!.id)) { editing = null; draw(); }
    },
    focus() { search.value = ""; draw(); search.focus(); },
  };
}
