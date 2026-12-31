import type { Chat, ChatInfo, FileContext, ToBridge, ToUi, Update } from "../../shared/protocol.ts";
import { chatView, stepText } from "./chat.ts";
import { composer, type Draft } from "./composer.ts";
import { $ } from "./dom.ts";
import { uploader } from "./files.ts";
import { icon } from "./icons.ts";
import { libraryPanel } from "./library.ts";
import { chatList } from "./list.ts";
import { notesPanel, proposal } from "./notes.ts";
import { picker } from "./picker.ts";
import { healthLine, problem, statusCard, type Health } from "./status.ts";
import { tooltips } from "./tip.ts";
import { afterConnect, updateBar } from "./update.ts";

declare const __TOKEN__: string;
declare const __PORT__: number;
declare const __VERSION__: string;

type Prefs = Pick<Chat, "level" | "effort">;

const WINDOW: Record<string, string> = { five_hour: "5-hour limit", seven_day: "weekly limit" };

let ws: WebSocket | null = null;
let fileId: string | null = null;
let context: FileContext | null = null;
let items: ChatInfo[] = [];
/** The chat on screen. null is a new, empty one. */
let chat: Chat | null = null;
let running: string | null = null;
/** The turn this window started; "new" until the bridge names its chat. */
let mine: string | null = null;
/** What to do before the message in the box can be sent. Gone once it is. */
let hint: HTMLElement | null = null;
/** The message on its way, until the bridge takes it. */
let sent: { draft: Draft; el: HTMLElement } | null = null;
/** Levels chosen here: for the next message of each chat, and for new chats. */
const choices = new Map<string, Prefs>();
let lastChoice: Prefs = { level: "auto", effort: "auto" };
let screen: "chat" | "list" | "notes" | "library" = "chat";
/** Where Back leads from the Customize screen. */
let from: "chat" | "list" = "chat";
let conventions = "";
let cardOpen = false;
/** Shown once the answer is complete, so it stays under it. */
let proposed: string | null = null;
let firstList = true;
let update: Update | null = null;
const health: Health = { connected: false, waited: false, status: null, bridge: null, plugin: __VERSION__ };

const toFigma = (m: unknown) => parent.postMessage({ pluginMessage: m }, "*");
const toBridge = (m: ToBridge) => { if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m)); };
const goto = (id: string) => toFigma({ type: "goto", id });

const view = chatView($("log"), {
  goto,
  quick: (text) => box.fill(text),
  openUrl: (url) => toFigma({ type: "open_url", url }),
  layerInfo: (ids) => toFigma({ type: "layer_info", ids }),
  preview: (id) => toFigma({ type: "preview", id }),
  fix: (points, items) => {
    const chosen = items.map((i) => points.items[i]!);
    const nodes = [...new Map(chosen.flatMap((p) => (p.node ? [[p.node.id, p.node] as const] : []))).values()];
    send({ text: `Fix ${chosen.length === 1 ? "this" : "these"}:\n${chosen.map((p) => `• ${p.title}`).join("\n")}`, nodes, tokens: [], attached: [], fix: { list: points.id, items } });
  },
});
const up = uploader({ send: toBridge, change: () => { box.uploads(); shelf.draw(); } });
const box = composer(up, { send, stop: () => toBridge({ type: "stop" }), goto, search: (m) => toFigma({ type: "search", ...m }), conventions: () => editNotes(conventions), error: (text) => { hint?.remove(); hint = view.add({ role: "error", text, at: "" }); } });
const shelf = libraryPanel($("library"), up, { send: toBridge, attach: (items) => { go("chat"); box.attach(items, shelf.thumb); } });
const notes = notesPanel($("notes"), { save: (text) => toBridge({ type: "conventions_save", text }), close: () => go(from) });
const level = picker($("levels"), (prefs) => {
  lastChoice = prefs;
  if (chat) choices.set(chat.id, prefs);
  toFigma({ type: "prefs_save", prefs });
});
const list = chatList($("list"), {
  open: (chatId) => { toBridge({ type: "chat_open", chatId }); go("chat"); },
  rename: (chatId, title) => toBridge({ type: "chat_rename", chatId, title }),
  notes: () => editNotes(conventions),
  remove: (chatId) => toBridge({ type: "chat_delete", chatId }),
});
const drawCard = statusCard($("card"), {
  retry: () => check(),
  close: () => { cardOpen = false; refresh(); },
});

const drawUpdate = updateBar($("update"), {
  install: () => toBridge({ type: "update" }),
  notes: (version) => toFigma({ type: "release_notes", version }),
});

/** Pressing "Check again" must always be seen to do something, also when nothing has changed. */
let checkTimer: ReturnType<typeof setTimeout> | undefined, checkStart = 0;
function check() {
  if (health.checking) return;
  Object.assign(health, { checking: true, result: null });
  checkStart = Date.now();
  if (health.connected) toBridge({ type: "status_check" });
  else connect();
  checkTimer = setTimeout(() => endCheck(health.connected ? "No answer. Close the plugin, open it again, and try once more." : "Still not connected."), health.connected ? 20_000 : 3000);
  refresh();
}
function endCheck(result: string) {
  if (!health.checking) return;
  clearTimeout(checkTimer);
  // An answer within a blink would look as if the button did nothing.
  checkTimer = setTimeout(() => { Object.assign(health, { checking: false, result }); refresh(); }, Math.max(0, 600 - (Date.now() - checkStart)));
}

const isRunning = () => !!chat && (running === chat.id || mine === chat.id);

function refresh() {
  const blocked = !!problem(health);
  $("title").textContent = screen === "list" ? "Chats" : screen === "notes" ? "Customize" : screen === "library" ? "Library" : chat?.title ?? "New chat";
  const dot = $("dot");
  const busy = running !== null || mine !== null;
  dot.className = blocked || !health.connected ? "" : busy ? "busy" : "on";
  dot.dataset.tip = busy && health.connected ? "Claude is working" : healthLine(health);
  dot.setAttribute("aria-label", dot.dataset.tip);
  $("back").hidden = screen === "list";
  $("back").dataset.tip = screen === "library" || (screen === "notes" && from === "chat") ? "Back to chat" : "Back to chats";
  $("back").setAttribute("aria-label", $("back").dataset.tip!);
  $("log").hidden = screen !== "chat";
  $("list").hidden = screen !== "list";
  $("notes").hidden = screen !== "notes";
  $("library").hidden = screen !== "library";
  shelf.show(screen === "library");
  $("card").hidden = !(blocked || cardOpen);
  $("compose").hidden = blocked || screen !== "chat";
  if (blocked || cardOpen) drawCard(health);
  const updating = update?.state === "installing";
  drawUpdate(health.connected || updating ? update : null, busy, __VERSION__);
  const here = mine !== null && (mine === "new" || mine === chat?.id);
  const open = !busy && !updating && health.connected && !!context && !!fileId;
  box.setState(here ? "mine" : open ? "ready" : "blocked");
  view.setReady(open);
  const state = $("busy");
  state.hidden = !busy;
  state.className = here ? "here" : "";
  state.dataset.tip = here ? "Claude is working" : running === chat?.id ? "Claude is working in another window" : "Claude is working in another chat";
  state.setAttribute("aria-label", state.dataset.tip);
  list.update({ items, running, current: chat?.id ?? null });
}

function go(to: typeof screen) {
  screen = to;
  refresh();
  if (to === "list") list.focus();
}

function editNotes(text: string) {
  if (screen !== "notes") from = screen === "list" ? "list" : "chat";
  go("notes");
  notes.open(text);
}

function show(next: Chat | null) {
  chat = next;
  view.show(chat, isRunning());
  level.set(chat ? choices.get(chat.id) ?? { level: chat.level, effort: chat.effort } : lastChoice);
  refresh();
}

function send(d: Draft): boolean {
  if (!context || mine !== null || ws?.readyState !== WebSocket.OPEN) return false;
  proposed = null;
  hint?.remove();
  mine = chat?.id ?? "new";
  toFigma({ type: "turn_start" });
  const el = view.add({ role: "user", text: d.text, at: "", thumbs: d.attached.flatMap((u) => (u.image && u.thumb ? [u.thumb] : [])), files: d.attached.flatMap(({ item: i }) => (i && i.kind !== "image" ? [{ number: i.number, name: i.name, kind: i.kind }] : [])), ...(d.nodes.length ? { nodes: d.nodes } : {}) });
  sent = { draft: d, el };
  $("log").scrollTop = $("log").scrollHeight;
  const { attached, ...rest } = d;
  toBridge({ type: "chat", chatId: chat?.id ?? null, ...rest, attach: attached.map((u) => u.item!.number), context, ...level.value });
  refresh();
  return true;
}

function offer(text: string) {
  view.extra(proposal(text, { save: () => toBridge({ type: "conventions_save", text }), edit: () => editNotes(text) }));
}

function endTurn(chatId: string | null) {
  mine = null;
  toFigma({ type: "turn_end", chatId });
}

function onBridge(m: ToUi) {
  switch (m.type) {
    case "ready":
      health.bridge = m.version;
      update = afterConnect(update, m.version);
      break;
    case "update":
      update = { version: m.version, state: m.state };
      break;
    case "status":
      health.status = { login: m.login, plan: m.plan, version: m.version, older: m.older };
      break;
    case "checked":
      endCheck(problem(health) ? "Checked just now. Nothing has changed." : { latest: "Checked just now. You have the newest version.", available: "Checked just now. A newer version is ready to install.", unknown: "Checked just now. GitHub did not say whether there is a newer version.", off: "Checked just now. Everything works." }[m.update]);
      return;
    case "library":
      return shelf.update(m.items);
    case "library_added":
      return up.added(m);
    case "library_thumb":
      return shelf.gotThumb(m.number, m.data);
    case "chats": {
      const finished = running !== null && m.running === null ? running : null;
      ({ items, running } = m);
      const info = items.find((c) => c.id === chat?.id);
      if (chat && info) chat.title = info.title;
      else if (chat && mine === null) show(null); // deleted, here or in another window
      // Another window just finished the chat shown here: load its answer.
      if (finished && finished === chat?.id) toBridge({ type: "chat_open", chatId: finished });
      if (firstList && !chat && mine === null && items[0]) toBridge({ type: "chat_open", chatId: items[0].id });
      firstList = false;
      break;
    }
    case "chat_opened":
      if (m.chat.id !== chat?.id) proposed = null;
      show(m.chat);
      if (proposed !== null && !isRunning()) offer(proposed);
      return;
    case "refused": {
      const back = sent;
      sent = null;
      if (mine !== null) endTurn(null);
      if (back) { back.el.remove(); if (!back.draft.fix) box.restore(back.draft); }
      view.add({ role: "error", text: m.text, at: "" });
      break;
    }
    case "turn_started":
      if (sent?.draft.fix) view.markSent(sent.draft.fix.list, sent.draft.fix.items);
      sent = null;
      if (mine === "new") {
        const { level: l, effort } = level.value;
        chat = { id: m.chatId, title: items.find((c) => c.id === m.chatId)?.title ?? "New chat", createdAt: "", updatedAt: "", sessionId: null, level: l, effort, lastLevel: null, messages: [] };
        choices.set(m.chatId, level.value);
      }
      mine = running = m.chatId;
      break;
    case "conventions":
      conventions = m.text;
      return;
    case "conventions_proposed":
      if (m.chatId === chat?.id) proposed = m.text;
      return;
    case "text":
      if (m.chatId === chat?.id) view.text(m.text);
      return;
    case "text_break":
      if (m.chatId === chat?.id) view.textBreak();
      return;
    case "tool_call":
      if (m.chatId === chat?.id) view.step(m.id, typeof m.args.summary === "string" ? m.args.summary : stepText(m.name));
      toFigma({ type: "tool_call", id: m.id, name: m.name, args: m.args });
      return;
    case "limit":
      if (m.percent !== null) {
        const used = Math.round(m.percent <= 1 ? m.percent * 100 : m.percent), el = $("limit");
        el.textContent = `${used}%`;
        el.dataset.tip = `${used}% of ${WINDOW[m.window] ?? "limit"} used`;
        el.className = used >= 80 ? "high" : "";
      }
      return;
    case "error":
      if (!m.chatId || m.chatId === chat?.id) view.add({ role: "error", text: m.text, at: "" });
      break;
    case "turn_done":
      if (m.chatId === chat?.id) view.finish(m.message);
      if (running === m.chatId) running = null;
      endTurn(m.chatId);
      if (proposed !== null && m.chatId === chat?.id) offer(proposed);
      break;
  }
  refresh();
}

window.onmessage = (e: MessageEvent) => {
  const m = e.data?.pluginMessage;
  switch (m?.type) {
    case "file":
      fileId = m.fileId;
      if (m.prefs) lastChoice = m.prefs;
      if (!chat) level.set(lastChoice);
      hello();
      return refresh();
    case "context":
      context = m.context;
      box.select(m.nodes, m.total);
      return refresh();
    case "tool_result":
      view.stepDone(m.id, m.reply.ok ? undefined : m.reply.error);
      return toBridge({ type: "tool_result", id: m.id, reply: m.reply });
    case "results":
      return box.results(m);
    case "goto_failed":
      box.gone(m.id);
      return view.gone(m.id);
    case "layer_info":
      return view.layerInfo(m.id, m.node);
    case "preview":
      return view.preview(m.id, m.data);
    case "new_frames":
      if (!m.chatId || !m.frames.length) return;
      toBridge({ type: "turn_frames", chatId: m.chatId, frames: m.frames });
      if (chat?.id === m.chatId) toBridge({ type: "chat_open", chatId: m.chatId });
  }
};

function hello() {
  if (fileId) toBridge({ type: "hello", fileId });
}

let retry: ReturnType<typeof setTimeout> | undefined;
function connect() {
  clearTimeout(retry);
  if (ws && ws.readyState !== WebSocket.CLOSED) return;
  const socket = (ws = new WebSocket(`ws://localhost:${__PORT__}/?token=${__TOKEN__}`));
  socket.onopen = () => {
    Object.assign(health, { connected: true, waited: false });
    hello();
    up.reconnected();
    shelf.reconnected();
    if (health.checking) toBridge({ type: "status_check" });
    refresh();
  };
  socket.onmessage = (e) => onBridge(JSON.parse(e.data));
  socket.onclose = () => {
    const lost = health.connected;
    Object.assign(health, { connected: false, status: null, bridge: null });
    running = null;
    sent = null;
    if (mine !== null) {
      view.add({ role: "error", text: "The connection to Claude was lost. What was done so far is saved.", at: "" });
      endTurn(null);
    }
    // An update restarts the bridge, and may have to put the old one back.
    if (lost) setTimeout(waited, update?.state === "installing" ? 90_000 : 5000);
    refresh();
    retry = setTimeout(connect, 2000);
  };
}
const waited = () => { if (!health.connected) { health.waited = true; refresh(); } };

for (const [id, name] of [["attach", "clip"], ["shelf", "library"], ["back", "back"], ["new", "compose"], ["mini", "collapse"]] as const) $(id).append(icon(name));
tooltips();
$("back").onclick = () => go(screen === "notes" ? from : screen === "library" ? "chat" : "list");
$("shelf").onclick = () => go("library");
document.addEventListener("dragover", (e) => e.preventDefault());
document.addEventListener("drop", (e) => {
  e.preventDefault();
  const files = [...(e.dataTransfer?.files ?? [])];
  if (screen === "library") shelf.take(files);
  else if (!$("compose").hidden) box.take(files);
});
document.addEventListener("paste", (e) => { if (screen === "library" && e.clipboardData?.files.length) { e.preventDefault(); shelf.take([...e.clipboardData.files]); } });
$("new").onclick = () => { show(null); go("chat"); box.focus(); };
$("dot").onclick = () => { cardOpen = !cardOpen; health.result = null; if (cardOpen) check(); refresh(); };
$("mini").onclick = () => {
  const on = document.body.classList.toggle("mini");
  $("mini").replaceChildren(icon(on ? "expand" : "collapse"));
  $("mini").setAttribute("aria-label", ($("mini").dataset.tip = on ? "Expand" : "Shrink to a small bar"));
  toFigma({ type: "collapse", on });
};
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !e.isComposing && (screen === "list" || screen === "library")) go("chat"); });
$("grip").onpointerdown = (e) => {
  const grip = e.currentTarget as HTMLElement;
  grip.setPointerCapture(e.pointerId);
  grip.onpointermove = (ev) => toFigma({ type: "resize", width: ev.clientX + 6, height: ev.clientY + 6 });
  grip.onpointerup = () => { grip.onpointermove = null; };
};

show(null);
toFigma({ type: "init" });
connect();
setTimeout(waited, 5000);
