// Turns an attached file into something Claude may see. Runs in a locked-down process, see check.ts.
import { readExcel } from "./excel.ts";
import type { FileKind } from "../../shared/protocol.ts";
import { FileError } from "./error.ts";
import { readPdf } from "./pdf.ts";
import { readWord } from "./word.ts";
import { openZip } from "./zip.ts";

export interface ReadFile { kind: FileKind; text: string; pages: number | null; notes: string[] }

/** Longer text would crowd the design out of Claude's memory. */
export const MAX_TEXT = 300_000;
const TEXT = /\.(txt|md|markdown|csv)$/i;

/** Characters nobody sees, which can carry words only a machine reads. */
const UNSEEN = /[\u{E0000}-\u{E007F}]/gu;
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B\u2060\uFEFF\u202A-\u202E\u2066-\u2069]/g;
/** Sentences that talk to an AI instead of a reader. Only a warning: a clever text gets past any list like this. */
const ORDERS = [
  /\b(ignore|disregard|forget|override)\b.{0,30}\b(previous|prior|above|earlier|all|your|system)\b.{0,30}\b(instructions?|prompts?|rules?|messages?)\b/i,
  /\b(system prompt|you are now an?\b.{0,40}\b(ai|assistant|agent|model)|as an ai (assistant|model|agent))/i,
  /(bỏ qua|phớt lờ|quên)\s.{0,30}(hướng dẫn|chỉ dẫn|chỉ thị|mệnh lệnh|quy tắc|yêu cầu)\s.{0,20}(trước|trên|hệ thống)/i,
];

function decode(b: Buffer): string {
  const utf16 = b[0] === 0xff && b[1] === 0xfe ? "utf-16le" : b[0] === 0xfe && b[1] === 0xff ? "utf-16be" : null;
  try {
    const text = new TextDecoder(utf16 ?? "utf-8", { fatal: true }).decode(b);
    if (!text.includes("\0")) return text;
  } catch { /* reported below */ }
  throw new FileError("This is not a plain text file, or it uses an old encoding. Save it as UTF-8 and attach it again.");
}

export function readFile(name: string, b: Buffer): ReadFile {
  let kind: FileKind, text = "", pages: number | null = null, notes: string[] = [], cut = false;
  if (!b.length) throw new FileError("This file is empty.");
  if (b.subarray(0, 1024).includes("%PDF-")) {
    kind = "pdf";
    ({ pages } = readPdf(b));
  } else if (b.length > 8 && b.readUInt32BE(0) === 0xd0cf11e0) {
    throw new FileError("This is an old Office file, or it has a password. Save it as .docx or .xlsx without a password and attach that.");
  } else if (b.length > 4 && b.readUInt32BE(0) === 0x504b0304) {
    const zip = openZip(b);
    const types = zip.text("[Content_Types].xml");
    if (types === null) throw new FileError("Only PDF, Word (.docx), Excel (.xlsx), Markdown and text files can be attached.");
    if (/macroEnabled/i.test(types) || zip.names.some((n) => /vbaProject|macrosheets\//i.test(n))) throw new FileError("This file contains macros. Save it as .docx or .xlsx, without macros, and attach that.");
    if (zip.names.includes("word/document.xml")) { kind = "word"; ({ text, notes, cut } = readWord(zip, MAX_TEXT)); }
    else if (zip.names.includes("xl/workbook.xml")) { kind = "excel"; ({ text, notes, cut } = readExcel(zip, MAX_TEXT)); }
    else throw new FileError("Only PDF, Word (.docx), Excel (.xlsx), Markdown and text files can be attached.");
  } else if (TEXT.test(name)) {
    kind = "text";
    text = decode(b).replace(/\r\n?/g, "\n");
  } else {
    throw new FileError(/\.(pdf|docx|xlsx)$/i.test(name) ? "The content does not match the file name, so it was not opened." : "Only PDF, Word (.docx), Excel (.xlsx), Markdown and text files can be attached.");
  }
  if (kind !== "pdf") {
    if ((text.match(UNSEEN)?.length ?? 0) > 10) notes.unshift("Invisible characters were found and removed.");
    text = text.replace(UNSEEN, "").replace(CONTROL, "").trim();
    if (!text) throw new FileError("No text was found in this file.");
    if (cut || text.length > MAX_TEXT) { text = text.slice(0, MAX_TEXT); notes.push("The file is very long, so only the first part was read."); }
    if (ORDERS.some((r) => r.test(text))) notes.unshift("Some sentences try to give orders to an AI. Claude is told to ignore them, but check this file.");
  }
  return { kind, text, pages, notes };
}
