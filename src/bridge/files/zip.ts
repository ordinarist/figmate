// Reads the parts of a .docx or .xlsx. Sizes written in the file are not trusted: unpacking stops at a real limit.
import { inflateRawSync } from "node:zlib";
import { FileError } from "./error.ts";

const MAX_ENTRIES = 5000;
const MAX_PART = 50 * 1024 * 1024;
const MAX_TOTAL = 100 * 1024 * 1024;
const BROKEN = "This file is damaged and could not be read.";

export interface Zip { names: string[]; text: (name: string) => string | null }

export function openZip(b: Buffer): Zip {
  let end = b.length - 22;
  while (end >= Math.max(0, b.length - 65_557) && b.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0 || b.readUInt32LE(end) !== 0x06054b50) throw new FileError(BROKEN);
  const count = b.readUInt16LE(end + 10);
  if (count > MAX_ENTRIES) throw new FileError("This file has too many parts to read safely.");
  const entries = new Map<string, { method: number; size: number; at: number }>();
  for (let i = 0, p = b.readUInt32LE(end + 16); i < count; i++) {
    if (b.readUInt32LE(p) !== 0x02014b50) throw new FileError(BROKEN);
    if (b.readUInt16LE(p + 8) & 1) throw new FileError("This file has a password. Save a copy without it and attach that.");
    const n = b.readUInt16LE(p + 28);
    const name = b.toString("utf8", p + 46, p + 46 + n);
    if (entries.has(name)) throw new FileError(BROKEN); // two parts with one name: readers would disagree about the content
    entries.set(name, { method: b.readUInt16LE(p + 10), size: b.readUInt32LE(p + 20), at: b.readUInt32LE(p + 42) });
    p += 46 + n + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
  }
  let total = 0;
  return {
    names: [...entries.keys()],
    text(name) {
      const e = entries.get(name);
      if (!e) return null;
      if (b.readUInt32LE(e.at) !== 0x04034b50) throw new FileError(BROKEN);
      const start = e.at + 30 + b.readUInt16LE(e.at + 26) + b.readUInt16LE(e.at + 28);
      const raw = b.subarray(start, start + e.size);
      if (e.method !== 0 && e.method !== 8) throw new FileError(BROKEN);
      let out: Buffer;
      try {
        out = e.method === 0 ? raw : inflateRawSync(raw, { maxOutputLength: MAX_PART });
      } catch (err) {
        throw new FileError((err as NodeJS.ErrnoException).code === "ERR_BUFFER_TOO_LARGE" ? "This file unpacks to something far too large, so it was not opened." : BROKEN);
      }
      total += out.length;
      if (total > MAX_TOTAL) throw new FileError("This file unpacks to something far too large, so it was not opened.");
      if (out[0] === 0xff || out[0] === 0xfe) return out.toString("utf16le"); // rare, but allowed
      return out.toString("utf8");
    },
  };
}
