// Claude reads the PDF itself. Here only: is it one, is it locked, how many pages.
import { inflateSync } from "node:zlib";
import { FileError } from "./error.ts";

/** What Claude accepts in one document. */
export const MAX_PAGES = 100;

/** The dictionary << … >> that holds this position. The outline of a PDF has a /Count too. */
function around(s: string, at: number): string {
  let from = at, to = at;
  for (let open = 0; from > 0 && at - from < 50_000; from--) {
    if (s.startsWith(">>", from)) { open++; from--; } else if (s.startsWith("<<", from)) { if (!open) break; open--; from--; }
  }
  for (let open = 0; to < s.length && to - at < 50_000; to++) {
    if (s.startsWith("<<", to)) { open++; to++; } else if (s.startsWith(">>", to)) { if (!open) break; open--; to++; }
  }
  return s.slice(from, to);
}

export function readPdf(b: Buffer): { pages: number | null } {
  if (b.subarray(0, 1024).indexOf("%PDF-") < 0) throw new FileError("This is not a real PDF file.");
  if (b.lastIndexOf("%%EOF") < 0) throw new FileError("This PDF is incomplete. Download or export it again.");
  const raw = b.toString("latin1");
  if (/\/Encrypt\s+\d+\s+\d+\s+R|\/Encrypt\s*<</.test(raw)) throw new FileError("This PDF is locked. Export a copy without protection and attach that.");
  let count = 0;
  const look = (s: string) => {
    for (const m of s.matchAll(/\/Type\s*\/Pages\b/g)) {
      count = Math.max(count, Number(/\/Count\s+(\d{1,6})\b/.exec(around(s, m.index))?.[1] ?? 0));
    }
  };
  look(raw);
  // Newer files pack these objects into compressed streams.
  let budget = 50 * 1024 * 1024;
  if (!count) for (const m of raw.matchAll(/\/Type\s*\/ObjStm\b/g)) {
    const start = raw.indexOf("stream", m.index);
    if (start < 0 || budget <= 0) break;
    const from = start + (raw.startsWith("stream\r\n", start) ? 8 : 7), to = raw.indexOf("endstream", from);
    try {
      const out = inflateSync(b.subarray(from, to < 0 ? undefined : to), { maxOutputLength: budget });
      budget -= out.length;
      look(out.toString("latin1"));
    } catch { /* another kind of compression: the number of pages stays unknown */ }
  }
  if (count > MAX_PAGES) throw new FileError(`This PDF has ${count} pages. Attach at most ${MAX_PAGES}: export only the pages that matter.`);
  return { pages: count || null };
}
