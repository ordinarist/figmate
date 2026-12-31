// The conversation on screen.
import type { Chat, ChatMessage, NodeRef, Points } from "../../shared/protocol.ts";
import { markdown } from "../markdown.ts";
import { h } from "./dom.ts";
import { fileChip } from "./files.ts";
import { pointsList } from "./points.ts";
import { chipText, kindOf, usedLine } from "./text.ts";

const STEP: Record<string, string> = {
  get_selection: "Look at the selection", read_node: "Read layers", find_nodes: "Find layers", list_tokens: "Read variables and styles",
  clone_frame: "Duplicate frame", run_figma_code: "Edit design", screenshot: "Check a screenshot", propose_conventions: "Suggest file rules", place_image: "Add your image",
  measure: "Measure contrast and sizes", read_file: "Read a file", view_images: "Look at images", list_library: "Look in the library", show_points: "List the suggestions",
};
export const stepText = (name: string) => STEP[name] ?? name;

export function kindIcon(n: NodeRef): HTMLElement {
  return h("i", { class: `kind ${n.kind ?? "shape"}`, "aria-hidden": "true" }, kindOf(n).icon);
}

export function chatView(log: HTMLElement, on: {
  goto: (id: string) => void; quick: (text: string) => void; openUrl: (url: string) => void; layerInfo: (ids: string[]) => void; preview: (id: string) => void; fix: (list: Points, items: number[]) => void;
}) {
  type Live = { parts: HTMLElement[]; bubble: { el: HTMLElement; text: string } | null; steps: Map<number, HTMLElement> };
  let live = null as Live | null;
  let ready = false;
  const lists = new Map<string, ReturnType<typeof pointsList>>();

  // Links inside an answer.
  log.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>(".bot [data-url], .bot [data-node]");
    if (b?.dataset.url) openLink(b, b.dataset.url);
    else if (b) on.goto(b.dataset.node!);
  });
  /** The words of a link can say anything, so the real address is shown first. */
  function openLink(b: HTMLElement, url: string) {
    const bare = (s: string) => s.trim().replace(/^https?:\/\//i, "").replace(/\/$/, "");
    const shown = b.nextElementSibling?.classList.contains("ask-url") ? b.nextElementSibling : null;
    if (shown) return shown.remove();
    if (bare(b.textContent ?? "") === bare(url)) return on.openUrl(url);
    const ask: HTMLElement = h("span", { class: "ask-url" }, h("span", {}, url), h("button", { onclick: () => { ask.remove(); on.openUrl(url); } }, "Open"));
    keepEnd(() => b.after(ask));
  }
  // A picture is taken only when it scrolls into view, because exporting costs Figma time.
  const seen = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) if (isIntersecting) { seen.unobserve(target); on.preview((target as HTMLElement).dataset.node!); }
  }, { root: log });
  const withId = (id: string, cls = "") => [...log.querySelectorAll<HTMLButtonElement>(`${cls}[data-node]`)].filter((el) => el.dataset.node === id);

  const keepEnd = (change: () => void) => {
    const stick = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
    change();
    if (stick) log.scrollTop = log.scrollHeight;
  };
  const add = <T extends HTMLElement>(el: T): T => {
    log.querySelector(".empty")?.remove();
    keepEnd(() => log.append(el));
    return el;
  };
  const layerButton = (n: NodeRef, text: string, cls: string) =>
    h("button", { class: cls, "data-node": n.id, tip: `${kindOf(n).label}: ${n.name}. Click to show it`, onclick: () => on.goto(n.id) }, kindIcon(n), h("span", {}, text));

  function message(m: ChatMessage): HTMLElement {
    if (m.role === "error") return h("div", { class: "error", role: "alert" }, m.text);
    if (m.role === "user") {
      return h("div", { class: "user" },
        m.thumbs?.length && h("div", { class: "thumbs" }, ...m.thumbs.map((src) => h("img", { src, alt: "Attached image" }))),
        m.files?.length && h("div", { class: "file-chips" }, ...m.files.map(fileChip)),
        m.text,
        m.nodes?.length && h("div", { class: "refs" }, ...m.nodes.slice(0, 6).map((n) => layerButton(n, n.name, "ref")), m.nodes.length > 6 && h("span", {}, `+${m.nodes.length - 6}`)),
      );
    }
    const body = h("div", { class: "bot" });
    body.innerHTML = markdown(m.text);
    const ids = [...body.querySelectorAll<HTMLElement>("[data-node]")].map((el) => el.dataset.node!);
    if (ids.length) queueMicrotask(() => on.layerInfo([...new Set(ids)])); // by then the message is on screen
    body.querySelectorAll(".preview").forEach((el) => seen.observe(el));
    const list = m.points && pointsList(m.points, { layer: (n) => layerButton(n, chipText(n), "ref"), fix: (items) => on.fix(m.points!, items) });
    if (list) { list.setReady(ready); lists.set(m.points!.id, list); }
    const bad = m.steps?.filter((s) => !s.ok).length ?? 0;
    return h("div", { class: "answer" },
      m.steps?.length && h("details", { class: "steps" },
        h("summary", {}, `${m.steps.length} action${m.steps.length === 1 ? "" : "s"}${bad ? `, ${bad} failed` : ""}`),
        ...m.steps.map((s) => h("div", { class: s.ok ? "step" : "step bad" }, `${s.ok ? "✓" : "!"} ${stepText(s.text)}`))),
      list?.el,
      body,
      m.frames?.length && h("div", { class: "frames" }, ...m.frames.map((f) => layerButton(f, `Go to ${f.name}`, "to-frame"))),
      m.used && h("div", { class: "meta" }, usedLine(m.used)),
    );
  }

  const startLive = (): Live => (live ??= { parts: [], bubble: null, steps: new Map() });
  const liveAdd = (el: HTMLElement) => {
    startLive().parts.push(add(el));
    return el;
  };

  return {
    show(chat: Chat | null, running: boolean) {
      live = null;
      seen.disconnect();
      lists.clear();
      log.replaceChildren();
      if (!chat?.messages.length) {
        log.append(h("div", { class: "empty" },
          h("h1", {}, "Figmate"),
          h("p", { class: "tagline" }, "From Conversation to Creation"),
          h("p", {}, "Select a frame on the canvas, then say what you need."),
          h("button", { onclick: () => on.quick("Make a 390px mobile version of this frame") }, "Make a mobile version"),
          h("button", { onclick: () => on.quick("/review ") }, "Review this frame")));
        return;
      }
      const last = chat.messages[chat.messages.length - 1]!;
      const partial = running && last.role === "assistant" ? last : null;
      for (const m of chat.messages) if (m !== partial) log.append(message(m));
      if (partial) {
        for (const s of partial.steps ?? []) liveAdd(h("div", { class: "step" }, `${s.ok ? "✓" : "…"} ${stepText(s.text)}`));
        if (partial.text) this.text(partial.text);
      }
      log.scrollTop = log.scrollHeight;
    },
    add: (m: ChatMessage) => add(message(m)),
    extra: (el: HTMLElement) => add(el),
    text(text: string) {
      const l = startLive();
      l.bubble ??= { el: liveAdd(h("div", { class: "bot" })), text: "" };
      const b = l.bubble;
      b.text += text;
      keepEnd(() => { b.el.innerHTML = markdown(b.text); });
    },
    textBreak() { if (live) live.bubble = null; },
    step(id: number, text: string) { startLive().steps.set(id, liveAdd(h("div", { class: "step" }, `… ${text}`))); },
    stepDone(id: number, error?: string) {
      const el = live?.steps.get(id);
      if (!el) return;
      el.textContent = el.textContent!.replace("…", error === undefined ? "✓" : "!");
      if (error !== undefined) { el.classList.add("bad"); el.dataset.tip = error.slice(0, 200); }
    },
    /** Swaps the live lines for the finished answer. */
    finish(m: ChatMessage | null) {
      const parts = live?.parts ?? [];
      live = null;
      if (!m) return;
      const done = message(m);
      keepEnd(() => {
        if (parts[0]?.isConnected) parts[0].before(done);
        else { log.querySelector(".empty")?.remove(); log.append(done); }
        for (const p of parts) p.remove();
      });
    },
    gone(id: string) {
      for (const el of withId(id)) { el.disabled = true; el.dataset.tip = "This layer is no longer in the file"; }
    },
    layerInfo(id: string, n: NodeRef | null) {
      if (!n) return this.gone(id);
      for (const el of withId(id, ".bot .ref")) {
        el.querySelector(".kind")?.replaceWith(kindIcon(n));
        el.dataset.tip = `${kindOf(n).label}: ${n.name}. Click to show it`;
      }
    },
    preview(id: string, data: string | null) {
      for (const el of withId(id, ".preview")) {
        if (data) keepEnd(() => el.replaceChildren(h("img", { src: `data:image/png;base64,${data}`, alt: el.textContent ?? "" })));
        else el.classList.add("none");
      }
    },
    setReady(on: boolean) { ready = on; for (const l of lists.values()) l.setReady(on); },
    markSent(list: string, items: number[]) { lists.get(list)?.markSent(items); },
  };
}
