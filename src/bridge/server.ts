import { randomUUID, timingSafeEqual } from "node:crypto";
import { WebSocketServer, type WebSocket } from "ws";
import { CLOSE_IMAGES, MAX_FILE_BYTES, MAX_FILES, MAX_IMAGES } from "../shared/protocol.ts";
import type { Chat, ChatMessage, ClaudeStatus, FileKind, LibraryItem, NodeRef, PickedLevel, Point, ToBridge, ToolReply, ToUi, TurnUsage, Update } from "../shared/protocol.ts";
import { fold } from "../plugin/fold.ts";
import { ChatStore } from "./chats.ts";
import { checkFile } from "./files/check.ts";
import { resolveLevel, type PickLevel } from "./levels.ts";
import { checkPicture, pictureType } from "./pictures.ts";
import { buildPrompt, libraryList, pointsToFix, unseenReviews, withHistory } from "./prompt.ts";
import type { CallPlugin } from "./tools.ts";
import { isLostSession, runTurn, type TurnEvent } from "./turn.ts";
import type { updateChecker } from "./update.ts";

const TOOL_TIMEOUT_MS = 120_000;

function tokenMatches(url: string | undefined, token: string): boolean {
  const given = Buffer.from(new URL(url ?? "/", "ws://localhost").searchParams.get("token") ?? "");
  const wanted = Buffer.from(token);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

type ChatRequest = Extract<ToBridge, { type: "chat" }>;
const LEVELS = ["auto", "basic", "balanced", "deep"];
const EFFORTS = ["auto", "low", "medium", "high"];

/** Characters read_file gives at once. */
const FILE_PART = 30_000;
const THUMB = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const cleanName = (name: unknown) => String(name).replace(/[\p{Cc}\p{Cf}]/gu, "").trim().slice(-120) || "file";

function isChatRequest(m: ChatRequest): boolean {
  return typeof m.text === "string" && (m.chatId === null || typeof m.chatId === "string") && [m.nodes, m.tokens, m.attach].every(Array.isArray)
    && typeof m.context?.page?.id === "string" && LEVELS.includes(m.level) && EFFORTS.includes(m.effort);
}

export interface ServerOptions {
  port: number;
  token: string;
  version: string;
  chatsDir: string;
  log?: (line: string) => void;
  onTurn?: (usage: TurnUsage, level: PickedLevel) => void;
  toolTimeoutMs?: number;
  run?: typeof runTurn;
  /** Chooses the level for Auto. */
  pick?: PickLevel;
  checkClaude?: () => Promise<ClaudeStatus>;
  /** Left out when this bridge is not the installed one. */
  updates?: { check: ReturnType<typeof updateChecker>; install: (version: string) => Promise<void> };
  /** Deletes the Claude session of a removed chat. */
  forget?: (sessionId: string) => Promise<void>;
}

export function startServer({ port, token, version, chatsDir, log = () => {}, onTurn, toolTimeoutMs = TOOL_TIMEOUT_MS, run = runTurn, pick = async () => null, checkClaude, updates, forget }: ServerOptions): WebSocketServer {
  /** One turn per file, even when the file is open in two windows. */
  const running = new Map<string, Chat>();
  const windows = new Map<string, Set<(m: ToUi) => void>>();
  const everyone = new Set<(m: ToUi) => void>();
  let update: Update | null = null;
  const setUpdate = (u: Update) => {
    update = u;
    for (const tell of everyone) tell({ type: "update", ...u });
  };
  const lookForUpdate = async (byHand = false) => {
    const found = await updates?.check(byHand);
    const version = found?.version;
    if (version && update?.state !== "installing" && update?.version !== version) setUpdate({ version, state: "available" });
    return !found ? "off" : found.failed ? "unknown" : version ? "available" : "latest";
  };
  const install = () => {
    if (!updates || !update || update.state === "installing") return;
    const { version } = update;
    setUpdate({ version, state: "installing" });
    log(`Đang cập nhật lên bản ${version}.`);
    updates.install(version).catch((err) => {
      log(`Không cập nhật được: ${err.message}`);
      setUpdate({ version, state: "failed" });
    });
  };
  const wss = new WebSocketServer({
    host: "127.0.0.1",
    port,
    maxPayload: 128 * 1024 * 1024,
    verifyClient: ({ req }, done) => {
      if (tokenMatches(req.url, token)) return done(true);
      log("Từ chối một kết nối không có mã bí mật đúng.");
      done(false, 401, "Unauthorized");
    },
  });

  wss.on("connection", (ws: WebSocket) => {
    log("Plugin đã kết nối.");
    const send = (m: ToUi) => {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m));
    };
    everyone.add(send);
    const pending = new Map<number, (r: ToolReply) => void>();
    let seq = 0;
    let turn: AbortController | null = null;
    let reading: Promise<unknown> = Promise.resolve();

    let file: { id: string; store: ChatStore } | null = null;

    const settleAll = (error: string) => {
      for (const done of [...pending.values()]) done({ ok: false, error });
    };
    const tellAll = (m: ToUi) => {
      if (file) for (const tell of windows.get(file.id) ?? []) tell(m);
    };
    const chatsChanged = () => {
      if (file) tellAll({ type: "chats", items: file.store.list(), running: running.get(file.id)?.id ?? null });
    };
    const leave = () => {
      if (file) windows.get(file.id)?.delete(send);
    };
    const callFor = (chatId: string): CallPlugin => (name, args) =>
      new Promise((resolve) => {
        const id = ++seq;
        const done = (r: ToolReply) => {
          clearTimeout(timer);
          pending.delete(id);
          resolve(r);
        };
        const timer = setTimeout(
          () => done({ ok: false, error: `Figma did not answer ${name} in ${toolTimeoutMs / 1000}s. It may still finish: read the layer before retrying, and use smaller steps.` }),
          toolTimeoutMs,
        );
        if (ws.readyState !== ws.OPEN || turn?.signal.aborted) return done({ ok: false, error: "Stopped." });
        pending.set(id, done);
        send({ type: "tool_call", chatId, id, name, args });
      });

    const refuse = (text: string) => send({ type: "refused", text });

    const chat = async (msg: ChatRequest) => {
      if (!file) return refuse("Figmate is not ready yet. Close the plugin and open it again.");
      if (!isChatRequest(msg)) return refuse("This message could not be read. Close the plugin and open it again.");
      const { library } = file.store;
      const attached = [...new Set(msg.attach)].map((n) => library.get(n)!);
      if (attached.includes(undefined!)) return refuse("One of the attached files is no longer in the Library. Remove it and send again.");
      const images = attached.filter((i) => i.kind === "image"), files = attached.filter((i) => i.kind !== "image");
      if (images.length > MAX_IMAGES) return refuse(`You can attach up to ${MAX_IMAGES} images per message.`);
      if (files.length > MAX_FILES) return refuse(`You can attach up to ${MAX_FILES} files per message.`);
      const pdfs = files.filter((f) => f.kind === "pdf");
      if (pdfs.reduce((sum, f) => sum + f.bytes, 0) > MAX_FILE_BYTES) return refuse("These PDFs are too large together. Send them in separate messages.");
      if (update?.state === "installing") return refuse("Figmate is updating. Send this again when it has finished.");
      const { id: fileId, store } = file;
      if (turn || running.has(fileId)) return refuse("Claude is busy with another chat in this file. Wait for it, or press Stop.");
      const review = msg.review === true;
      if (review && !msg.nodes.length) return refuse("Select a frame on the canvas first, then send /review again.");
      const current = msg.chatId ? store.get(msg.chatId) : store.create(review ? `Review ${msg.nodes[0]!.name}` : msg.text, msg.level, msg.effort);
      if (!current) return refuse("This chat is no longer on this computer.");
      const list = msg.fix && current.messages.find((m) => m.points?.id === msg.fix!.list)?.points;
      const ticked = msg.fix && Array.isArray(msg.fix.items) ? [...new Set(msg.fix.items)].sort((a, b) => a - b) : [];
      if (msg.fix && (!list || !ticked.length || !ticked.every((i) => list.items[i]))) return refuse("These points are no longer in this chat. Run the review again.");

      const abort = (turn = new AbortController());
      const chatId = current.id;
      running.set(fileId, current);
      const past = [...current.messages];
      const nodes = msg.nodes.slice(0, 50);
      const thumbs = images.map((i) => library.part(i.number, "thumb").toString());
      const now = () => new Date().toISOString();
      Object.assign(current, { level: msg.level, effort: msg.effort });
      const question: ChatMessage = { role: "user", text: msg.text, at: now(), ...(review ? { review } : {}), ...(nodes.length ? { nodes } : {}), ...(thumbs.length ? { thumbs, images: images.map((i) => i.number) } : {}),
        ...(files.length ? { files: files.map(({ number, name, kind, pages }) => ({ number, name, kind: kind as FileKind, ...(pages ? { pages } : {}) })) } : {}) };
      current.messages.push(question);
      const answer: ChatMessage = { role: "assistant", text: "", at: now(), ...(review ? { review } : {}) };
      const save = () => store.save(current);
      const answering = () => { if (!current.messages.includes(answer)) current.messages.push(answer); };
      const fail = (text: string) => {
        current.messages.push({ role: "error", text, at: now() });
        save();
        send({ type: "error", chatId, text });
      };
      let gap = false, broke = false;
      const emit = (e: TurnEvent) => {
        if (e.type === "session") {
          if (review) return; // thrown away afterwards; the chat keeps its own session
          current.sessionId = e.sessionId;
          store.save(current);
        } else if (e.type === "error") { broke = true; fail(e.text); }
        else if (e.type === "limit") send(e);
        else {
          if (e.type === "text") {
            answering();
            answer.text += (gap && answer.text ? "\n\n" : "") + e.text;
            gap = false;
          } else {
            gap = true;
            save();
          }
          send({ ...e, chatId });
        }
      };
      const callFigma = callFor(chatId);
      const look = (i: LibraryItem, among: number) => {
        const data = library.part(i.number, among > CLOSE_IMAGES ? "small" : "seen");
        return { label: `Image ${i.number}: ${i.name}`, mime: pictureType(data), data: data.toString("base64") };
      };
      const noPicture = (numbers: number[]): ToolReply => {
        const known = (review ? images : library.items().filter((i) => i.kind === "image")).map((i) => i.number);
        return { ok: false, error: `There is no picture ${numbers.join(", ")}. ${known.length ? `Pictures: ${known.join(", ")}.` : "There are no pictures yet."}` };
      };
      const call: CallPlugin = async (name, args) => {
        const step = { text: typeof args.summary === "string" ? args.summary : name, ok: false };
        answering();
        (answer.steps ??= []).push(step);
        save();
        if (name === "propose_conventions") {
          step.ok = true;
          send({ type: "conventions_proposed", chatId, text: String(args.text).slice(0, 2000) });
          return { ok: true, value: "Shown to the user. It is saved only if they accept it." };
        }
        if (name === "show_points") {
          const items = args.items as Array<Point & { layer_id?: string }>;
          const ids = [...new Set(items.flatMap((i) => i.layer_id ?? []))];
          const found = ids.length ? await callFigma(name, { ids }) : null;
          const nodes = new Map(found?.ok ? ids.map((id, i) => [id, (found.value as Array<NodeRef | null>)[i]]) : []);
          answer.points = {
            id: randomUUID(), sent: [],
            items: items.map(({ severity, title, problem, fix, layer_id }) => {
              const node = layer_id ? nodes.get(layer_id) : null;
              return { severity, title, ...(problem ? { problem } : {}), fix, ...(node ? { node } : {}) };
            }),
          };
          step.ok = true;
          const unknown = ids.filter((id) => !nodes.get(id));
          return { ok: true, value: { shown: items.length, ...(unknown.length ? { unknown_layers: unknown } : {}) } };
        }
        if (name === "read_file") {
          const old = current.files?.find((f) => f.number === args.number);
          const known = old ?? library.get(args.number);
          if (!known) return { ok: false, error: `There is no file ${args.number}. The library has: ${library.items().filter((i) => i.kind !== "image").map((f) => `${f.number} "${f.name}"`).join(", ") || "no documents"}.` };
          if (known.kind === "image") return { ok: false, error: "This is a picture. Use view_images." };
          if (known.kind === "pdf") return { ok: false, error: "A PDF is only visible in the message it is attached to. Ask the user to pick it in the Library and attach it." };
          const text = old ? store.fileText(chatId, old.number) ?? "" : library.part(known.number, "txt").toString();
          const from = Number(args.from ?? 0), to = Math.min(text.length, from + FILE_PART);
          step.ok = true;
          return { ok: true, value: { file: known.name, characters: `${from}-${to} of ${text.length}`, text: text.slice(from, to) } };
        }
        if (name === "place_image") {
          const { number, ...rest } = args as { number: number };
          const old = current.images?.some((i) => i.number === number);
          if (!old && library.get(number)?.kind !== "image") return noPicture([number]);
          args = { data: old ? store.image(chatId, number) : library.part(number).toString("base64"), ...rest };
        }
        if (name === "view_images") {
          const numbers = [...new Set(args.numbers as number[])];
          const wrong = numbers.filter((n) => library.get(n)?.kind !== "image" || (review && !images.some((i) => i.number === n)));
          if (wrong.length) return noPicture(wrong);
          step.ok = true;
          return { ok: true, value: undefined, pictures: numbers.map((n) => look(library.get(n)!, numbers.length)) };
        }
        if (name === "list_library") {
          const q = fold(String(args.query ?? ""));
          step.ok = true;
          return { ok: true, value: library.items().filter((i) => fold(i.name).includes(q)).map(({ at: _, bytes: _b, notes: _n, ...i }) => i) };
        }
        const reply = await callFigma(name, args);
        step.ok = reply.ok;
        return reply;
      };

      let usage: TurnUsage | null = null;
      try {
        const documents = (question.files ?? []).map((f) => ({ ...f, text: f.kind === "pdf" ? "" : library.part(f.number, "txt").toString() }));
        if (list) list.sent = [...new Set([...list.sent, ...ticked])];
        store.save(current);
        chatsChanged();
        send({ type: "turn_started", chatId });
        const stopped = new Promise<null>((resolve) => abort.signal.addEventListener("abort", () => resolve(null), { once: true }));
        const picked = review
          ? { level: msg.level === "auto" ? ("balanced" as const) : msg.level, auto: msg.level === "auto" }
          : await resolveLevel(msg.level, current.lastLevel, () => Promise.race([pick(msg.text, nodes, images.length, abort.signal), stopped]));
        if (abort.signal.aborted) return;
        if (!review) current.lastLevel = picked.level;
        send({ type: "turn_level", chatId, ...picked });
        const focus = review ? msg.text.replace(/^\s*\/review(?=\s|$)/i, "").trim() : "";
        const text = review ? `Review the selected layers.${focus ? ` Focus on: ${focus}` : ""}` : msg.text;
        // The list of the library is long, so it is sent only when it changed since Claude was last told.
        const items = library.items();
        const listed = items.map((i) => i.number).join();
        const plain = (tell: boolean) => (list ? pointsToFix(ticked.map((i) => list.items[i]!)) : "") + buildPrompt(text, nodes, msg.tokens.slice(0, 50), images, msg.context, store.conventions(), documents, !review && tell ? libraryList(items) : "");
        // Without a Claude session, earlier messages are only in our own copy.
        const prompt = !review && current.sessionId ? unseenReviews(past) + plain(listed !== (current.librarySeen ?? "")) : review ? plain(false) : withHistory(plain(!!items.length), past);
        const input = { chat: review ? { sessionId: null } : current, review, prompt, images: images.map((i) => look(i, images.length)), documents: pdfs.map((f) => ({ name: f.name, data: library.part(f.number).toString("base64") })), level: picked.level, effort: msg.effort };
        try {
          usage = await run(input, call, emit, abort);
        } catch (err) {
          if (review || !current.sessionId || !isLostSession(err)) throw err;
          current.sessionId = null;
          usage = await run({ ...input, prompt: withHistory(plain(!!items.length), past) }, call, emit, abort);
        }
        // A PDF Claude could not take would make every later message of the session fail too.
        if (pdfs.length && broke && !answer.text) current.sessionId = null;
        if (!review && !broke) current.librarySeen = listed;
        if (usage) {
          answer.used = { ...picked, seconds: usage.seconds, toolCalls: usage.toolCalls };
          onTurn?.(usage, picked.level);
        }
      } catch (err) {
        fail(`Something went wrong: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        turn = null;
        running.delete(fileId);
        try {
          save();
        } catch (err) {
          log(`Không lưu được chat: ${(err as Error).message}`);
        }
        send({ type: "turn_done", chatId, message: current.messages.includes(answer) ? answer : null });
        chatsChanged();
      }
    };

    const sendStatus = async () => {
      const s = await checkClaude?.().catch(() => ({ login: "error" as const }));
      if (s) send({ type: "status", ...s });
    };

    const addToLibrary = async ({ id, name: given, data, image }: Extract<ToBridge, { type: "library_add" }>) => {
      if (typeof id !== "string") return;
      const no = (error: string) => send({ type: "library_added", id, error });
      if (!file) return no("Figmate is not ready yet. Close the plugin and open it again.");
      const { library } = file.store, tell = tellAll;
      const name = cleanName(given);
      try {
        let item: LibraryItem;
        if (image) {
          const [original, seen, small] = ([["original", 4096], ["seen", 1568], ["small", 320]] as const).map(([k, side]) => checkPicture(image[k]?.mime, image[k]?.data, side));
          if (!original || !seen || !small || typeof image.thumb !== "string" || image.thumb.length >= 60_000 || !THUMB.test(image.thumb)) return no("This image is damaged, or is not a real PNG, JPEG or WebP image.");
          item = library.add({ name, kind: "image", width: original.width, height: original.height, ...(image.transparent === true ? { transparent: true } : {}) }, original.data, { seen: seen.data, small: small.data, thumb: image.thumb });
        } else {
          if (typeof data !== "string") return no("This file could not be read.");
          if (data.length > MAX_FILE_BYTES * 1.4) return no("This file is larger than 20 MB.");
          const bytes = Buffer.from(data, "base64");
          if (bytes.length > MAX_FILE_BYTES) return no("This file is larger than 20 MB.");
          const read = await checkFile(name, bytes);
          if ("error" in read) return no(read.error);
          item = library.add({ name, kind: read.kind, ...(read.pages ? { pages: read.pages } : {}), ...(read.notes.length ? { notes: read.notes } : {}) }, bytes, read.text ? { txt: read.text } : {});
        }
        send({ type: "library_added", id, item });
        tell({ type: "library", items: library.items() });
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if (code) log(`Không lưu được vào kho: ${code}`);
        no(code ? "This file could not be saved on this computer. Check the free disk space and try again." : (err as Error).message);
      }
    };

    const setFile = (fileId: string) => {
      if (turn) return;
      leave();
      file = { id: fileId, store: new ChatStore(chatsDir, fileId) };
      if (!windows.has(fileId)) windows.set(fileId, new Set());
      windows.get(fileId)!.add(send);
      send({ type: "conventions", text: file.store.conventions() });
      send({ type: "library", items: file.store.library.items() });
      send({ type: "chats", items: file.store.list(), running: running.get(fileId)?.id ?? null });
      void sendStatus();
      if (update) send({ type: "update", ...update });
      void lookForUpdate();
    };

    const handle = (msg: ToBridge) => {
      if (msg.type === "hello") return setFile(msg.fileId);
      if (msg.type === "chat") {
        // Reached when even saving fails, such as on a full disk.
        return void chat(msg).catch((err) => {
          log(`Lỗi khi lưu chat: ${err.code ?? err.name}`);
          refuse("The chat could not be saved on this computer. Check the free disk space and try again.");
        });
      }
      if (msg.type === "status_check") {
        return void Promise.all([lookForUpdate(true), sendStatus()]).then(([found]) => send({ type: "checked", update: found }));
      }
      if (msg.type === "update") {
        // Installing restarts the bridge, which would cut the answer off.
        if (running.size) return send({ type: "error", text: "Claude is still working, maybe in another file. Update when it has finished." });
        return install();
      }
      if (msg.type === "tool_result") return pending.get(msg.id)?.(msg.reply);
      // One after the other: each may use a lot of memory.
      if (msg.type === "library_add") return void (reading = reading.then(() => addToLibrary(msg)));
      if (msg.type === "stop") {
        turn?.abort();
        return settleAll("Stopped by the user.");
      }
      if (!file) return;
      const { id: fileId, store } = file;
      const live = running.get(fileId);
      switch (msg.type) {
        case "chat_open": {
          const found = live?.id === msg.chatId ? live : store.get(msg.chatId);
          return send(found ? { type: "chat_opened", chat: found } : { type: "error", text: "This chat is no longer on this computer." });
        }
        case "chat_rename":
          store.rename(msg.chatId, String(msg.title));
          if (live?.id === msg.chatId) live.title = store.get(msg.chatId)?.title ?? live.title;
          return chatsChanged();
        case "chat_delete": {
          if (live?.id === msg.chatId) return send({ type: "error", text: "This chat is still running. Press Stop before deleting it." });
          const sessionId = store.remove(msg.chatId)?.sessionId;
          if (sessionId) forget?.(sessionId).catch((err) => log(`Không xoá được phiên Claude: ${err.message}`));
          return chatsChanged();
        }
        case "library_delete":
          store.library.remove(Array.isArray(msg.numbers) ? msg.numbers : []);
          return tellAll({ type: "library", items: store.library.items() });
        case "library_thumbs":
          for (const n of Array.isArray(msg.numbers) ? msg.numbers : []) if (store.library.get(n)?.kind === "image") send({ type: "library_thumb", number: n, data: store.library.part(n, "thumb").toString() });
          return;
        case "conventions_save":
          store.saveConventions(String(msg.text));
          return tellAll({ type: "conventions", text: store.conventions() });
        case "turn_frames": {
          const done = live?.id === msg.chatId ? live : store.get(msg.chatId);
          const last = done?.messages.findLast((m) => m.role === "assistant");
          if (!done || !last || !Array.isArray(msg.frames)) return;
          last.frames = msg.frames.slice(0, 3) as NodeRef[];
          return store.save(done);
        }
      }
    };

    ws.on("message", (raw) => {
      let msg: ToBridge;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (!msg || typeof msg !== "object") return;
      try {
        handle(msg);
      } catch (err) {
        send({ type: "error", text: `Something went wrong: ${err instanceof Error ? err.message : String(err)}` });
      }
    });
    ws.on("error", (err) => log(`Lỗi kết nối: ${err.message}`));
    ws.on("close", () => {
      log("Plugin đã ngắt kết nối.");
      everyone.delete(send);
      leave();
      turn?.abort();
      settleAll("The plugin was closed.");
    });
    send({ type: "ready", version });
  });
  return wss;
}
