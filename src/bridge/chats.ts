// Chats and file notes, kept on this computer: <root>/<fileId>/<chatId>.json
import { randomUUID } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Library } from "./library.ts";
import type { Chat, ChatInfo, Effort, Level } from "../shared/protocol.ts";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID.test(s);

const MAX_TITLE = 80;
const MAX_CONVENTIONS = 2000;

export class ChatStore {
  private dir: string;
  readonly library: Library;

  constructor(root: string, fileId: string) {
    if (!isUuid(fileId)) throw new Error("Bad file id");
    this.dir = join(root, fileId);
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    this.library = new Library(join(this.dir, "library"), () => 1 + Math.max(0, ...this.all().map((c) => Math.max(c.images?.length ?? 0, c.files?.length ?? 0))));
  }

  private all(): Chat[] {
    return readdirSync(this.dir).filter((f) => f.endsWith(".json")).map((f) => this.get(f.slice(0, -5))).filter((c): c is Chat => c !== null);
  }

  list(): ChatInfo[] {
    return this.all()
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map(({ id, title, updatedAt }) => ({ id, title, updatedAt }));
  }

  get(chatId: string): Chat | null {
    if (!isUuid(chatId)) return null;
    try {
      const chat = JSON.parse(readFileSync(this.path(chatId), "utf8"));
      return chat?.id === chatId && typeof chat.title === "string" && typeof chat.updatedAt === "string" && Array.isArray(chat.messages) ? chat : null;
    } catch {
      return null;
    }
  }

  create(firstText: string, level: Level, effort: Effort): Chat {
    const text = firstText.trim().replace(/\s+/g, " ") || "New chat";
    const chars = [...text];
    const now = new Date().toISOString();
    const chat: Chat = {
      id: randomUUID(),
      title: chars.length > 40 ? `${chars.slice(0, 40).join("").trimEnd()}…` : text,
      createdAt: now,
      updatedAt: now,
      sessionId: null,
      level,
      effort,
      lastLevel: null,
      messages: [],
    };
    this.save(chat);
    return chat;
  }

  save(chat: Chat): void {
    chat.updatedAt = new Date().toISOString();
    this.write(this.path(chat.id), JSON.stringify(chat));
  }

  rename(chatId: string, title: string): void {
    const chat = this.get(chatId);
    const clean = title.trim().slice(0, MAX_TITLE);
    if (!chat || !clean) return;
    chat.title = clean;
    this.write(this.path(chatId), JSON.stringify(chat)); // keeps its place in the list
  }

  remove(chatId: string): Chat | null {
    const chat = this.get(chatId);
    if (chat) {
      rmSync(this.path(chatId), { force: true });
      rmSync(join(this.dir, chatId), { recursive: true, force: true });
    }
    return chat;
  }

  /** A picture kept with an older chat, as base64. */
  image(chatId: string, number: number): string {
    return readFileSync(this.imagePath(chatId, number)).toString("base64");
  }

  /** What was read from a document of an older chat; null for a PDF, which Claude reads itself. */
  fileText(chatId: string, number: number): string | null {
    try {
      return readFileSync(`${this.filePath(chatId, number)}.txt`, "utf8");
    } catch {
      return null;
    }
  }

  conventions(): string {
    try {
      return readFileSync(join(this.dir, "conventions.md"), "utf8");
    } catch {
      return "";
    }
  }

  saveConventions(text: string): void {
    this.write(join(this.dir, "conventions.md"), text.trim().slice(0, MAX_CONVENTIONS));
  }

  private imagePath(chatId: string, number: number): string {
    if (!isUuid(chatId) || !Number.isInteger(number)) throw new Error("Bad image");
    return join(this.dir, chatId, String(number));
  }

  private filePath(chatId: string, number: number): string {
    if (!isUuid(chatId) || !Number.isInteger(number)) throw new Error("Bad file");
    return join(this.dir, chatId, "files", String(number));
  }

  private path(chatId: string): string {
    if (!isUuid(chatId)) throw new Error("Bad chat id");
    return join(this.dir, `${chatId}.json`);
  }

  /** A crash in the middle of a write must not damage the previous version. */
  private write(file: string, text: string): void {
    const temp = `${file}.tmp`;
    writeFileSync(temp, text, { mode: 0o600 });
    renameSync(temp, file);
  }
}
