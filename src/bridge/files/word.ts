// The text of a .docx: headings, lists and tables. Hidden text is left out and reported.
import { FileError } from "./error.ts";
import { readXml } from "./xml.ts";
import type { Zip } from "./zip.ts";

const off = (v: string | undefined) => v === "0" || v === "false" || v === "off" || v === "none";

interface Style { heading: number; hidden: boolean; list: boolean }
function readStyles(xml: string | null): Map<string, Style> {
  const styles = new Map<string, Style & { basedOn?: string }>();
  let now: (Style & { basedOn?: string }) | null = null;
  if (xml) readXml(xml, {
    open(name, attr) {
      if (name === "style") styles.set(attr("styleId") ?? "", (now = { heading: 0, hidden: false, list: false }));
      else if (!now) return;
      else if (name === "name") now.heading = Number(/^heading ([1-6])$/i.exec(attr("val") ?? "")?.[1] ?? (/^title$/i.test(attr("val") ?? "") ? 1 : 0));
      else if (name === "basedOn") now.basedOn = attr("val");
      else if (name === "vanish" && !off(attr("val"))) now.hidden = true;
      else if (name === "numPr") now.list = true;
    },
    close(name) { if (name === "style") now = null; },
  });
  for (const s of styles.values()) {
    for (let p = s.basedOn, n = 0; p && styles.has(p) && n < 10; p = styles.get(p)!.basedOn, n++) { s.hidden ||= styles.get(p)!.hidden; s.list ||= styles.get(p)!.list; }
  }
  return styles;
}

export function readWord(zip: Zip, max: number): { text: string; notes: string[]; cut: boolean } {
  const xml = zip.text("word/document.xml");
  if (xml === null) throw new FileError("This file is damaged and could not be read.");
  const styles = readStyles(zip.text("word/styles.xml"));

  let out = "", hidden = 0, white = 0, skip = 0;
  const cells: string[] = []; // open table cells, innermost last
  const rows: string[][] = [];
  const paragraphs: Array<{ text: string; heading: number; list: number; hidden: boolean }> = [];
  const runs: Array<{ hidden: boolean; white: boolean }> = [];
  let inText = 0;
  const line = (s: string) => {
    if (cells.length) cells[cells.length - 1] += (cells.at(-1) ? " / " : "") + s;
    else out += `${s}\n`;
  };
  const put = (s: string) => {
    const p = paragraphs.at(-1), r = runs.at(-1);
    if (!p) return;
    if (p.hidden || r?.hidden) { if (s.trim()) hidden += s.length; return; }
    if (r?.white && s.trim()) white += s.length;
    p.text += s;
  };
  // The same content again for old programs, and text that was moved away.
  const SKIP = new Set(["Fallback", "moveFrom", "del"]);

  readXml(xml, {
    open(name, attr) {
      if (SKIP.has(name)) skip++;
      if (skip) return;
      const p = paragraphs.at(-1), r = runs.at(-1);
      switch (name) {
        case "p": paragraphs.push({ text: "", heading: 0, list: -1, hidden: false }); break;
        case "pStyle": { const s = styles.get(attr("val") ?? ""); if (p && s) { p.heading = s.heading; p.hidden = s.hidden; if (s.list && !s.heading) p.list = Math.max(p.list, 0); } break; }
        case "numPr": if (p) p.list = Math.max(p.list, 0); break;
        case "ilvl": if (p) p.list = Math.min(8, Number(attr("val")) || 0); break;
        case "r": runs.push({ hidden: false, white: false }); break;
        case "rStyle": if (r && styles.get(attr("val") ?? "")?.hidden) r.hidden = true; break;
        case "vanish": if (r) r.hidden = !off(attr("val")); break;
        case "sz": if (r && Number(attr("val")) <= 4) r.hidden = true; break; // two points or less
        case "color": if (r && /^f[c-f]f[c-f]f[c-f]$/i.test(attr("val") ?? "")) r.white = true; break;
        case "t": inText++; break;
        case "tab": if (r) put(" "); break;
        case "br": case "cr": put("\n"); break;
        case "tbl": if (!cells.length && out && !out.endsWith("\n\n")) out += "\n"; break;
        case "tr": rows.push([]); break;
        case "tc": cells.push(""); break;
      }
    },
    close(name) {
      if (SKIP.has(name)) { skip--; return; }
      if (skip) return;
      switch (name) {
        case "t": inText--; break;
        case "r": runs.pop(); break;
        case "p": {
          const p = paragraphs.pop();
          const text = p?.text.trim();
          if (!p || !text) break;
          line(cells.length ? text.replace(/\n/g, " ") : p.heading ? `\n${"#".repeat(p.heading)} ${text}` : p.list >= 0 ? `${"  ".repeat(p.list)}- ${text}` : `${text}\n`);
          break;
        }
        case "tc": rows.at(-1)?.push((cells.pop() ?? "").replace(/\|/g, "/")); break;
        case "tr": { const r = rows.pop(); if (r?.some(Boolean)) line(`| ${r.join(" | ")} |`); break; }
        case "tbl": if (!cells.length) out += "\n"; break;
      }
    },
    text(s) { if (inText && !skip) put(s); },
    done: () => out.length > max,
  });

  const pictures = zip.names.filter((n) => n.startsWith("word/media/")).length;
  return {
    text: out.replace(/\n{3,}/g, "\n\n").trim(),
    cut: out.length > max,
    notes: [
      ...(hidden ? ["Hidden text was found and left out."] : []),
      ...(white ? ["Some text is white and may not be visible on the page."] : []),
      ...(pictures ? [`${pictures} picture${pictures === 1 ? "" : "s"} inside ${pictures === 1 ? "was" : "were"} not read. Attach ${pictures === 1 ? "it as an image" : "them as images"} if needed.`] : []),
    ],
  };
}
