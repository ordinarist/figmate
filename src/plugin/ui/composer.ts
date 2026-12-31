// Message box: layers in use, autocomplete, sending.
import type { LibraryItem, NodeRef, TokenRef } from "../../shared/protocol.ts";
import { fold } from "../fold.ts";
import { kindIcon } from "./chat.ts";
import { $, h } from "./dom.ts";
import { tray as attachments, type Upload, type uploader } from "./files.ts";
import { icon } from "./icons.ts";
import { chipText, contextNodes, insert, keyAction, kindOf, summarize, trigger, uniqueLabel, usedTokens, type Trigger } from "./text.ts";

interface Option { word: string; icon: Node; text: string; hint?: string; pick?: () => void }

export interface Draft { text: string; nodes: NodeRef[]; tokens: TokenRef[]; attached: Upload[]; review?: boolean; fix?: { list: string; items: number[] } }

const COMMANDS = [
  { name: "mobile", word: "Make a 390px mobile version of this frame", hint: "Make a 390px mobile version" },
  { name: "review", word: "/review", hint: "Find what to improve. Add a focus if you like" },
  { name: "rules", word: "", hint: "Edit the design rules of this file" },
];

export function composer(up: ReturnType<typeof uploader>, on: {
  send: (d: Draft) => boolean; stop: () => void; goto: (id: string) => void; search: (m: { seq: number; trigger: string; query: string }) => void; conventions: () => void; error: (text: string) => void;
}) {
  const input = $<HTMLTextAreaElement>("input"), send = $<HTMLButtonElement>("send"), chips = $("chips"), menu = $("names");
  let selected: NodeRef[] = [], total = 0, pinned: NodeRef[] = [], tokens: TokenRef[] = [];
  let hidden = new Set<string>(), expanded = false;
  let options: Option[] = [], active = 0, open: Trigger | null = null, seq = 0, timer: ReturnType<typeof setTimeout> | undefined;
  /** A name already chosen or closed: its menu stays shut until that text changes. */
  let dismissed: { start: number; text: string } | null = null;
  /** The names for what was just typed are still on their way. */
  let pending = false;
  let held: "Enter" | "Tab" | null = null;
  let state: "ready" | "mine" | "blocked" = "blocked";

  let tray: ReturnType<typeof attachments> | undefined;

  /** Enter was pressed while files were still on their way: the message goes as soon as they are in. */
  let waiting = false;

  const refresh = () => {
    if (waiting && (state !== "ready" || !tray!.busy() || tray!.get().some((u) => u.state === "bad"))) {
      waiting = false;
      if (state === "ready") queueMicrotask(submit);
    }
    send.textContent = state === "mine" ? "Stop" : waiting ? "Wait…" : "Send";
    send.className = state === "mine" ? "stop" : "";
    send.disabled = state === "blocked" || (state === "ready" && ((!input.value.trim() && !tray?.get().length) || !!tray?.busy()));
  };

  // Layers

  const pin = (n: NodeRef) => {
    const have = pinned.find((p) => p.id === n.id);
    if (have) return have;
    const p = { ...n, label: `@${uniqueLabel(n.name, pinned.map((o) => o.label!.slice(1)))}` };
    pinned.push(p);
    return p;
  };
  const chip = (n: NodeRef, isPinned: boolean) => {
    const drop = () => {
      if (isPinned) { pinned = pinned.filter((p) => p.id !== n.id); hidden.add(n.id); } else hidden.add(n.id);
      drawChips();
    };
    return h("span", { class: isPinned ? "chip pinned" : "chip", "data-node": n.id },
      h("button", { class: "name", tip: `${kindOf(n).label}: ${n.name}. Click to show it`, onclick: () => on.goto(n.id) }, kindIcon(n), h("span", {}, chipText(n))),
      !isPinned && h("button", { class: "icon", tip: "Pin: keep this layer when you select something else", "aria-label": `Pin ${n.name}`, onclick: () => { pin(n); drawChips(); } }, icon("pin")),
      h("button", { class: "icon", tip: "Remove from message", "aria-label": `Remove ${n.name}`, onclick: drop }, icon("close")));
  };
  const loose = () => selected.filter((n) => !hidden.has(n.id) && !pinned.some((p) => p.id === n.id));
  function drawChips() {
    const free = loose();
    const grouped = free.length > 5;
    chips.replaceChildren(
      ...pinned.map((n) => chip(n, true)),
      ...(grouped ? [h("button", { class: "chip group", "aria-expanded": String(expanded), onclick: () => { expanded = !expanded; drawChips(); } }, summarize(free, total > selected.length ? total : undefined), icon("chevron"))] : []),
      ...(grouped && !expanded ? [] : free.map((n) => chip(n, false))));
    if (!chips.childNodes.length) chips.textContent = "No layer selected";
  }

  // Autocomplete

  const closeMenu = () => {
    open = null;
    options = [];
    pending = false;
    held = null;
    menu.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  };
  const drawMenu = () => {
    menu.hidden = !options.length;
    input.setAttribute("aria-expanded", String(!!options.length));
    if (!options.length) return;
    menu.replaceChildren(...options.map((o, i) =>
      h("div", { id: `name-${i}`, role: "option", class: "option", "aria-selected": String(i === active), onpointerdown: (e: Event) => { e.preventDefault(); accept(i); } },
        o.icon, h("span", {}, o.text), o.hint && h("small", {}, o.hint))));
    input.setAttribute("aria-activedescendant", `name-${active}`);
    menu.children[active]?.scrollIntoView({ block: "nearest" });
  };
  const show = (next: Option[]) => { options = next; active = 0; drawMenu(); };
  function accept(i: number) {
    const o = options[i], t = open;
    if (!o || !t) return;
    closeMenu();
    const word = o.word;
    const next = insert(input.value, t.start, input.selectionStart, word);
    input.value = next.value;
    input.setSelectionRange(next.caret, next.caret);
    dismissed = word ? { start: t.start, text: word } : null;
    o.pick?.();
    grow();
    refresh();
  }
  function look() {
    const t = trigger(input.value, input.selectionStart);
    if (dismissed && !input.value.startsWith(dismissed.text, dismissed.start)) dismissed = null;
    clearTimeout(timer);
    seq++;
    if (!t || t.start === dismissed?.start) return closeMenu();
    open = t;
    pending = false;
    held = null;
    if (t.char === "/") {
      const q = fold(t.query);
      return show(COMMANDS.filter((c) => c.name.startsWith(q)).map((c) => ({
        word: c.word,
        icon: h("i", { class: "kind" }, "/"), text: `/${c.name}`, hint: c.hint,
        pick: c.name === "rules" ? () => { input.value = input.value.trimStart(); on.conventions(); } : undefined,
      })));
    }
    const mine = seq;
    pending = true;
    timer = setTimeout(() => on.search({ seq: mine, trigger: t.char, query: t.query }), 150);
  }

  const grow = () => {
    input.style.height = "auto";
    input.style.overflowY = "hidden"; // a scrollbar would narrow the text while it is measured
    input.style.height = `${Math.min(160, Math.max(56, input.scrollHeight + 2))}px`;
    if (input.scrollHeight > input.clientHeight) input.style.overflowY = "auto";
  };

  function submit() {
    const text = input.value.trim();
    const attached = tray!.get(), files = attached.filter((u) => !u.image);
    if (state !== "ready" || (!text && !attached.length)) return;
    if (attached.some((f) => f.state === "bad")) return on.error("Remove the file that could not be attached, then send again.");
    if (tray!.busy()) { waiting = true; return refresh(); }
    const nodes = contextNodes(pinned, loose());
    const review = /^\/review(\s|$)/i.test(text);
    if (review && !nodes.length) return on.error("Select a frame on the canvas first, then send /review again.");
    if (!on.send({ text: text || (files.length ? `Read ${files.map((f) => f.name).join(", ")}` : `Look at ${attached.length === 1 ? "this image" : "these images"}.`), attached, nodes, tokens: usedTokens(text, tokens), ...(review ? { review } : {}) })) return;
    input.value = "";
    tokens = [];
    tray!.set([]);
    dismissed = null;
    closeMenu();
    grow();
    refresh();
  }

  input.oninput = () => { waiting = false; grow(); refresh(); look(); };
  input.onblur = closeMenu;
  input.onkeydown = (e) => {
    const action = keyAction(e, pending || !menu.hidden);
    if (!action) return;
    e.preventDefault();
    if (action === "send") submit();
    else if (action === "accept") {
      if (pending) held = e.key as "Enter" | "Tab"; // the list on screen may be for older text
      else accept(active);
    }
    else if (action === "close") { e.stopPropagation(); dismissed = open && { start: open.start, text: input.value.slice(open.start, input.selectionStart) }; closeMenu(); }
    else if (options.length) { active = (active + (action === "down" ? 1 : options.length - 1)) % options.length; drawMenu(); }
  };
  send.onclick = () => (state === "mine" ? on.stop() : submit());
  tray = attachments($("images"), $("files"), up, { change: refresh, error: on.error });
  $("compose").addEventListener("paste", (e) => {
    const files = [...(e.clipboardData?.files ?? [])];
    // Copied cells or slides bring a picture of themselves beside their text; a file copied in Finder brings its name.
    const text = e.clipboardData!.getData("text/plain").trim();
    if (!files.length || (text && files.every((f) => f.type.startsWith("image/") && !text.includes(f.name)))) return;
    e.preventDefault();
    tray!.take(files);
  });
  const browse = $<HTMLInputElement>("browse");
  $("attach").onclick = () => browse.click();
  browse.onchange = () => { tray!.take([...browse.files!]); browse.value = ""; input.focus(); };
  drawChips();
  refresh();

  return {
    select(nodes: NodeRef[], all = nodes.length) { selected = nodes; total = all; hidden = new Set(); expanded = false; drawChips(); },
    results(m: { seq: number; items: Array<NodeRef | TokenRef> }) {
      if (m.seq !== seq || !open) return;
      const key = held;
      pending = false;
      held = null;
      show(m.items.map((item): Option => {
        if (open!.char === "{") {
          const t = item as TokenRef;
          const swatch = t.value?.startsWith("#") ? h("i", { class: "swatch" }) : h("i", { class: "kind" }, "{}");
          if (t.value?.startsWith("#")) swatch.style.background = t.value;
          return { word: `{${t.name}}`, icon: swatch, text: t.name, hint: t.value, pick: () => tokens.push(t) };
        }
        const n = item as NodeRef;
        const label = pinned.find((p) => p.id === n.id)?.label ?? `@${uniqueLabel(n.name, pinned.map((p) => p.label!.slice(1)))}`;
        return { word: label, icon: kindIcon(n), text: chipText(n), hint: kindOf(n).label, pick: () => { pin(n); drawChips(); } };
      }));
      if (key && options.length) accept(0);
      else if (key === "Enter") submit(); // no such name: it was just text
    },
    gone(id: string) {
      for (const el of chips.querySelectorAll<HTMLElement>("[data-node]")) {
        if (el.dataset.node !== id) continue;
        el.classList.add("gone");
        el.querySelector(".name span")!.textContent = "Layer is gone";
      }
    },
    /** Puts back a message that was not taken. */
    restore(d: Draft) {
      if (input.value.trim()) return;
      tokens = d.tokens;
      tray!.set(d.attached);
      this.fill(d.text);
    },
    fill(text: string) { input.value = text; grow(); refresh(); input.focus(); },
    take: (files: File[]) => tray!.take(files),
    attach: (items: LibraryItem[], thumb: (n: number) => string | undefined) => { tray!.attach(items, thumb); input.focus(); },
    uploads: () => tray!.draw(),
    setState(next: typeof state) { state = next; refresh(); },
    focus: () => input.focus(),
  };
}
