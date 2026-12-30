// The visible cells of an .xlsx, sheet by sheet. Hidden sheets, rows and columns are left out and reported.
import { FileError } from "./error.ts";
import { readXml } from "./xml.ts";
import type { Zip } from "./zip.ts";

const MAX_COLUMNS = 100;
const on = (v: string | undefined) => v === "1" || v === "true";
const column = (ref: string) => { let n = 0; for (const c of /^[A-Z]{1,3}/.exec(ref)?.[0] ?? "") n = n * 26 + c.charCodeAt(0) - 64; return n; };

type Format = "date" | "percent" | "";
const formatOf = (code: string): Format => { const plain = code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, ""); return /%/.test(plain) ? "percent" : /[ymdhs]/i.test(plain) ? "date" : ""; };
/** How each cell style shows a number, as far as it changes what one reads. */
function formats(xml: string | null): Format[] {
  const custom = new Map<string, Format>(), styles: Format[] = [];
  let inside = false;
  if (xml) readXml(xml, {
    open(name, attr) {
      if (name === "numFmt") custom.set(attr("numFmtId") ?? "", formatOf(attr("formatCode") ?? ""));
      else if (name === "cellXfs") inside = true;
      else if (name === "xf" && inside) {
        const id = attr("numFmtId") ?? "0", n = Number(id);
        styles.push(custom.get(id) ?? (n === 9 || n === 10 ? "percent" : (n >= 14 && n <= 22) || (n >= 27 && n <= 36) || (n >= 45 && n <= 47) || (n >= 50 && n <= 58) ? "date" : ""));
      }
    },
    close(name) { if (name === "cellXfs") inside = false; },
  });
  return styles;
}
function showDate(serial: number, from1904: boolean): string {
  const ms = Math.round((serial + (from1904 ? 1462 : 0) - 25569) * 86_400) * 1000;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime()) || serial < 0) return String(serial);
  const iso = d.toISOString();
  const time = iso.slice(11, 16);
  return serial < 1 ? time : time === "00:00" ? iso.slice(0, 10) : `${iso.slice(0, 10)} ${time}`;
}

export function readExcel(zip: Zip, max: number): { text: string; notes: string[]; cut: boolean } {
  const book = zip.text("xl/workbook.xml");
  if (book === null) throw new FileError("This file is damaged and could not be read.");
  const sheets: Array<{ name: string; hidden: boolean; rel: string }> = [];
  let from1904 = false;
  readXml(book, {
    open(name, attr) {
      if (name === "sheet") sheets.push({ name: attr("name") ?? "", hidden: (attr("state") ?? "visible") !== "visible", rel: attr("id") ?? "" });
      if (name === "workbookPr") from1904 = on(attr("date1904"));
    },
  });
  const files = new Map<string, string>();
  readXml(zip.text("xl/_rels/workbook.xml.rels") ?? "", { open(name, attr) { if (name === "Relationship") files.set(attr("Id") ?? "", attr("Target") ?? ""); } });

  const shared: string[] = [];
  let item = "", inT = false, phonetic = 0;
  readXml(zip.text("xl/sharedStrings.xml") ?? "", {
    open(name) { if (name === "si") item = ""; else if (name === "t") inT = true; else if (name === "rPh") phonetic++; },
    close(name) { if (name === "si") shared.push(item); else if (name === "t") inT = false; else if (name === "rPh") phonetic--; },
    text(s) { if (inT && !phonetic) item += s; },
  });
  const looks = formats(zip.text("xl/styles.xml"));

  let out = "", hiddenCells = false, wide = false;
  for (const sheet of sheets) {
    if (sheet.hidden || out.length > max) continue;
    const target = files.get(sheet.rel) ?? "";
    const xml = zip.text(target.startsWith("/") ? target.slice(1) : `xl/${target}`);
    if (xml === null) continue;
    out += `${out ? "\n" : ""}## Sheet: ${sheet.name}\n`;
    const hiddenColumns: Array<[number, number]> = [];
    let row: string[] = [], rowHidden = false, at = 0, type = "", style = 0, value = "", formula = "", reading: "value" | "formula" | null = null;
    readXml(xml, {
      open(name, attr) {
        if (name === "col" && on(attr("hidden"))) hiddenColumns.push([Number(attr("min")), Number(attr("max"))]);
        else if (name === "row") { row = []; at = 0; rowHidden = on(attr("hidden")); }
        else if (name === "c") { at = column(attr("r") ?? "") || at + 1; type = attr("t") ?? "n"; style = Number(attr("s") ?? 0); value = formula = ""; }
        else if (name === "v" || name === "t") reading = "value";
        else if (name === "f") reading = "formula";
      },
      close(name) {
        if (name === "v" || name === "t" || name === "f") reading = null;
        else if (name === "c") {
          let shown = type === "s" ? shared[Number(value)] ?? "" : type === "b" ? (value === "1" ? "TRUE" : "FALSE") : type === "n" && value && looks[style] === "date" ? showDate(Number(value), from1904) : type === "n" && value && looks[style] === "percent" ? `${Number((Number(value) * 100).toFixed(4))}%` : value;
          if (!shown && formula) shown = `=${formula}`;
          shown = shown.trim();
          if (!shown) return;
          if (rowHidden || hiddenColumns.some(([a, b]) => at >= a && at <= b)) { hiddenCells = true; return; }
          if (at > MAX_COLUMNS) { wide = true; return; }
          row[at - 1] = shown.replace(/\s*\n\s*/g, " / ").replace(/\|/g, "/");
        } else if (name === "row" && row.length) out += `| ${Array.from(row, (c) => c ?? "").join(" | ")} |\n`;
      },
      text(s) { if (reading === "value") value += s; else if (reading === "formula") formula += s; },
      done: () => out.length > max,
    });
  }
  const hidden = sheets.filter((s) => s.hidden).map((s) => `“${s.name.slice(0, 40)}”`);
  return {
    text: out.trim(),
    cut: out.length > max,
    notes: [
      ...(hidden.length ? [`Hidden sheet${hidden.length === 1 ? "" : "s"} left out: ${hidden.slice(0, 5).join(", ")}${hidden.length > 5 ? "…" : ""}`] : []),
      ...(hiddenCells ? ["Hidden rows or columns were left out."] : []),
      ...(wide ? [`Only the first ${MAX_COLUMNS} columns were read.`] : []),
    ],
  };
}
