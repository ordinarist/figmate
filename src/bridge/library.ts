// Pictures and documents of one Figma file, shared by all its chats: <root>/<fileId>/library/
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { LibraryItem } from "../shared/protocol.ts";

type Entry = LibraryItem & { hash: string };
interface Index { next: number; items: Entry[] }
/** "" is the thing itself; pictures also have copies for Claude and for the window, documents the text that was read. */
type Part = "" | "seen" | "small" | "thumb" | "txt";

export const MAX_ITEMS = 200;
export const MAX_BYTES = 1024 ** 3;

export class Library {
  private dir: string;
  private first: () => number;
  private max: { items: number; bytes: number };

  /** first: the lowest number not yet used for an attachment in this file's older chats. */
  constructor(dir: string, first: () => number, max = { items: MAX_ITEMS, bytes: MAX_BYTES }) {
    this.dir = dir;
    this.first = first;
    this.max = max;
  }

  /** Newest first. */
  items(): LibraryItem[] {
    return this.read().items.map(({ hash: _, ...item }) => item).reverse();
  }

  get(number: unknown): LibraryItem | undefined {
    return this.items().find((i) => i.number === number);
  }

  /** The same content is kept once, under the name it came with first. */
  add(item: Omit<LibraryItem, "number" | "bytes" | "at">, content: Buffer, copies: Partial<Record<Exclude<Part, "">, Buffer | string>>): LibraryItem {
    const index = this.read();
    const hash = createHash("sha256").update(content).digest("hex");
    const known = index.items.find((i) => i.hash === hash);
    if (known) return this.get(known.number)!;
    if (index.items.length >= this.max.items) throw new Error(`The library is full (${this.max.items} files). Delete some you no longer need.`);
    if (index.items.reduce((sum, i) => sum + i.bytes, content.length) > this.max.bytes) throw new Error("The library is full (1 GB). Delete some files you no longer need.");
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    const entry: Entry = { ...item, number: index.next, bytes: content.length, at: new Date().toISOString(), hash };
    writeFileSync(this.path(entry.number), content, { mode: 0o600 });
    for (const [part, data] of Object.entries(copies)) writeFileSync(this.path(entry.number, part as Part), data, { mode: 0o600 });
    index.items.push(entry);
    index.next++;
    this.write(index);
    return this.get(entry.number)!;
  }

  part(number: number, part: Part = ""): Buffer {
    return readFileSync(this.path(number, part));
  }

  remove(numbers: unknown[]): void {
    const index = this.read();
    const gone = index.items.filter((i) => numbers.includes(i.number));
    if (!gone.length) return;
    index.items = index.items.filter((i) => !gone.includes(i));
    this.write(index); // first, so that nothing listed is ever missing
    for (const { number } of gone) for (const part of ["", "seen", "small", "thumb", "txt"] as const) rmSync(this.path(number, part), { force: true });
  }

  private path(number: number, part: Part = ""): string {
    if (!Number.isInteger(number)) throw new Error("Bad number");
    return join(this.dir, part ? `${number}.${part}` : String(number));
  }

  /** Read every time: another window of the same file may have changed it. */
  private read(): Index {
    try {
      const index = JSON.parse(readFileSync(join(this.dir, "index.json"), "utf8"));
      if (Number.isInteger(index.next) && Array.isArray(index.items)) return index;
    } catch { /* none yet, or damaged */ }
    // Numbers of files that lie there are not used again, because chats may mention them.
    const used = existsSync(this.dir) ? readdirSync(this.dir).map((f) => parseInt(f, 10) || 0) : [];
    return { next: Math.max(this.first(), ...used.map((n) => n + 1)), items: [] };
  }

  private write(index: Index): void {
    const file = join(this.dir, "index.json"), temp = `${file}.tmp`;
    writeFileSync(temp, JSON.stringify(index), { mode: 0o600 });
    renameSync(temp, file);
  }
}
