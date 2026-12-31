// Small Office files, PDFs and pictures for the tests.
import { deflateRawSync, deflateSync } from "node:zlib";

export function zip(parts: Record<string, string | Buffer>): Buffer {
  const body: Buffer[] = [], index: Buffer[] = [];
  let at = 0;
  for (const [name, data] of Object.entries(parts)) {
    const raw = Buffer.from(data as string), packed = deflateRawSync(raw), n = Buffer.from(name);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(8, 8); head.writeUInt32LE(packed.length, 18); head.writeUInt32LE(raw.length, 22); head.writeUInt16LE(n.length, 26);
    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0); dir.writeUInt16LE(8, 10); dir.writeUInt32LE(packed.length, 20); dir.writeUInt32LE(raw.length, 24); dir.writeUInt16LE(n.length, 28); dir.writeUInt32LE(at, 42);
    body.push(head, n, packed); index.push(dir, n);
    at += 30 + n.length + packed.length;
  }
  const list = Buffer.concat(index), end = Buffer.alloc(22), count = Object.keys(parts).length;
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(count, 8); end.writeUInt16LE(count, 10); end.writeUInt32LE(list.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...body, list, end]);
}
const TYPES = "<Types/>";
export const docx = (body: string, more: Record<string, string | Buffer> = {}) => zip({ "[Content_Types].xml": TYPES, "word/document.xml": `<?xml version="1.0"?><w:document><w:body>${body}</w:body></w:document>`, ...more });
export const p = (text: string, run = "", para = "") => `<w:p><w:pPr>${para}</w:pPr><w:r><w:rPr>${run}</w:rPr><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
export const xlsx = (sheets: Array<{ name: string; state?: string; xml: string }>, more: Record<string, string> = {}) => zip({
  "[Content_Types].xml": TYPES,
  "xl/workbook.xml": `<workbook><sheets>${sheets.map((s, i) => `<sheet name="${s.name}" sheetId="${i + 1}"${s.state ? ` state="${s.state}"` : ""} r:id="r${i}"/>`).join("")}</sheets></workbook>`,
  "xl/_rels/workbook.xml.rels": `<Relationships>${sheets.map((_, i) => `<Relationship Id="r${i}" Target="worksheets/s${i}.xml"/>`).join("")}</Relationships>`,
  ...Object.fromEntries(sheets.map((s, i) => [`xl/worksheets/s${i}.xml`, `<worksheet>${s.xml}</worksheet>`])),
  ...more,
});

/** One page with one line of text. */
export function pdf(text = "Hello", pages = 1, extra = ""): Buffer {
  const objects = [
    `<</Type/Catalog/Pages 2 0 R/Outlines<</Count 999>>>>`,
    `<</Type/Pages/Kids[${Array(pages).fill("3 0 R").join(" ")}]/Count ${pages}>>`,
    `<</Type/Page/Parent 2 0 R/MediaBox[0 0 400 200]/Contents 4 0 R/Resources<</Font<</F 5 0 R>>>>>>`,
    (() => { const s = `BT /F 18 Tf 20 100 Td (${text}) Tj ET`; return `<</Length ${s.length}>>stream\n${s}\nendstream`; })(),
    `<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>`,
  ];
  let out = "%PDF-1.4\n";
  const at = objects.map((o, i) => { const n = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return n; });
  const xref = out.length;
  out += `xref\n0 6\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer<</Size 6/Root 1 0 R${extra}>>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

const TABLE = [...Array(256).keys()].map((n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
export function pngChunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type), data]);
  let crc = 0xffffffff;
  for (const x of body) crc = TABLE[(crc ^ x) & 255]! ^ (crc >>> 8);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, body.length + 4);
  return out;
}
/** A solid colour picture. */
export function png([r, g, b]: [number, number, number] = [220, 20, 30], width = 64, height = width, extra: Buffer[] = []): Buffer {
  const head = Buffer.alloc(13); head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, Buffer.from([r, g, b]))]);
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), pngChunk("IHDR", head), ...extra, pngChunk("IDAT", deflateSync(Buffer.concat(Array(height).fill(row)))), pngChunk("IEND", Buffer.alloc(0))]);
}

/** What the plugin sends to the library for a picture. */
export const picture = (data: Buffer, more = {}) => {
  const copy = { mime: "image/png", data: data.toString("base64") };
  return { original: copy, seen: copy, small: copy, thumb: `data:image/png;base64,${copy.data}`, transparent: false, ...more };
};
