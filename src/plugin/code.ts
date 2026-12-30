// Runs in Figma's sandbox: the only place that reads or changes the file.
import { fileId, layerRef, searchLayers, searchTokens, topFrames } from "./layers.ts";
import { runTool } from "./tools.ts";

const DEFAULT = { width: 400, height: 640 };
const COLLAPSED = { width: 240, height: 44 };
const post = (m: unknown) => figma.ui.postMessage(m);

function sendContext() {
  const { selection } = figma.currentPage;
  post({
    type: "context",
    nodes: selection.slice(0, 50).map(layerRef),
    total: selection.length,
    context: { file: figma.root.name, page: { id: figma.currentPage.id, name: figma.currentPage.name } },
  });
}

async function goto(id: string) {
  const node: any = await figma.getNodeByIdAsync(id);
  if (!node || node.removed) return post({ type: "goto_failed", id });
  let page = node;
  while (page.type !== "PAGE") page = page.parent;
  if (page.id !== figma.currentPage.id) await figma.setCurrentPageAsync(page);
  figma.currentPage.selection = [node];
  figma.viewport.scrollAndZoomIntoView([node]);
}

/** A small picture of a layer as it looks now. */
async function preview(id: string): Promise<string> {
  const n: any = await figma.getNodeByIdAsync(id);
  const scale = Math.min(1, 640 / n.width, 1600 / n.height);
  return figma.base64Encode(await n.exportAsync({ format: "PNG", constraint: { type: "SCALE", value: scale } }));
}

async function main() {
  // No position here: Figma itself reopens the window where it was last.
  let size = { ...DEFAULT, ...(await figma.clientStorage.getAsync("window").catch(() => null)) };
  figma.showUI(__html__, { ...size, themeColors: true, title: "Figmate" });

  // Jobs run one at a time, and one failure must not block the next.
  let queue: Promise<unknown> = Promise.resolve();
  const enqueue = (job: () => unknown) => { queue = queue.then(job).catch((err) => console.error(err)); };

  let turn: { page: PageNode; before: Set<string> } | null = null;
  let lastSearch = -1;
  let saving: ReturnType<typeof setTimeout> | undefined;

  figma.ui.onmessage = (msg: any) => {
    switch (msg.type) {
      case "init":
        void figma.clientStorage.getAsync("prefs").catch(() => null).then((prefs) => post({ type: "file", fileId: fileId(), prefs: prefs ?? null }));
        sendContext();
        break;
      // One undo step per chat turn: Cmd+Z takes back everything Claude did in it.
      case "turn_start":
        enqueue(() => {
          fileId();
          figma.commitUndo();
          turn = { page: figma.currentPage, before: new Set(topFrames(figma.currentPage).map((n) => n.id)) };
        });
        break;
      case "turn_end":
        enqueue(() => {
          figma.commitUndo();
          const made = turn ? topFrames(turn.page).filter((n) => n.type === "FRAME" && !turn!.before.has(n.id)) : [];
          turn = null;
          post({ type: "new_frames", chatId: msg.chatId, frames: made.slice(0, 3).map(layerRef) });
        });
        break;
      case "tool_call":
        enqueue(async () => post({ type: "tool_result", id: msg.id, reply: await runTool(msg.name, msg.args) }));
        break;
      case "search": {
        const dropped = () => msg.seq !== lastSearch;
        lastSearch = msg.seq;
        void (msg.trigger === "{" ? searchTokens(msg.query) : searchLayers(figma.currentPage, msg.query, 8, dropped))
          .catch(() => [])
          .then((items) => { if (!dropped()) post({ type: "results", seq: msg.seq, items }); });
        break;
      }
      case "goto":
        void goto(msg.id).catch(() => post({ type: "goto_failed", id: msg.id }));
        break;
      case "release_notes":
        if (/^\d+\.\d+\.\d+$/.test(msg.version)) figma.openExternal(`https://github.com/ordinarist/figmate/releases/tag/v${msg.version}`);
        break;
      case "open_url":
        if (/^https?:\/\//i.test(msg.url)) figma.openExternal(msg.url);
        break;
      case "layer_info":
        for (const id of msg.ids) void figma.getNodeByIdAsync(id).catch(() => null).then((n: any) => post({ type: "layer_info", id, node: n && n.type !== "PAGE" ? layerRef(n) : null }));
        break;
      case "preview":
        void preview(msg.id).catch(() => null).then((data) => post({ type: "preview", id: msg.id, data }));
        break;
      case "prefs_save":
        void figma.clientStorage.setAsync("prefs", msg.prefs);
        break;
      case "collapse": {
        const s = msg.on ? COLLAPSED : size;
        figma.ui.resize(s.width, s.height);
        break;
      }
      case "resize":
        size = { width: Math.max(320, Math.round(msg.width)), height: Math.max(360, Math.round(msg.height)) };
        figma.ui.resize(size.width, size.height);
        clearTimeout(saving);
        saving = setTimeout(() => void figma.clientStorage.setAsync("window", size), 400);
        break;
    }
  };
  figma.on("selectionchange", () => { fileId(); sendContext(); });
  figma.on("currentpagechange", sendContext);
}

void main();
