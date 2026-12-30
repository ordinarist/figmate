// A small forward-only XML reader. It knows no DTD, no external entities and no links, so a file cannot make it fetch or expand anything.
import { FileError } from "./error.ts";

export interface XmlHandler {
  open?: (name: string, attr: (name: string) => string | undefined) => void;
  close?: (name: string) => void;
  text?: (text: string) => void;
  /** Checked after each element; true ends the reading early. */
  done?: () => boolean;
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
export const unescape = (s: string) => !s.includes("&") ? s : s.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|(\w{2,4}));/gi, (all, dec, hex, name) => {
  if (name) return NAMED[name] ?? all;
  const code = dec ? Number(dec) : parseInt(hex, 16);
  return code <= 0x10ffff ? String.fromCodePoint(code) : "";
});
/** Prefixes differ between programs, so only the part after the colon counts. */
const local = (name: string) => name.slice(name.indexOf(":") + 1);

export function readXml(xml: string, on: XmlHandler): void {
  for (let i = 0; ;) {
    const lt = xml.indexOf("<", i);
    if (lt < 0) return;
    if (lt > i) on.text?.(unescape(xml.slice(i, lt)));
    const skip = (end: string) => { const at = xml.indexOf(end, lt); if (at < 0) throw new FileError("This file is damaged and could not be read."); i = at + end.length; return at; };
    if (xml.startsWith("<!--", lt)) { skip("-->"); continue; }
    if (xml.startsWith("<![CDATA[", lt)) { const at = skip("]]>"); on.text?.(xml.slice(lt + 9, at)); continue; }
    if (xml.startsWith("<?", lt)) { skip("?>"); continue; }
    if (xml.startsWith("<!", lt)) throw new FileError("This file contains something Office files never need, so it was not opened.");
    let gt = lt + 1;
    for (let quote = ""; ; gt++) {
      const c = xml[gt];
      if (c === undefined) throw new FileError("This file is damaged and could not be read.");
      if (quote) { if (c === quote) quote = ""; } else if (c === '"' || c === "'") quote = c;
      else if (c === ">") break;
    }
    i = gt + 1;
    if (xml[lt + 1] === "/") on.close?.(local(xml.slice(lt + 2, gt).trim()));
    else {
      const selfClosed = xml[gt - 1] === "/";
      const body = xml.slice(lt + 1, selfClosed ? gt - 1 : gt);
      const cut = body.search(/\s/);
      const name = local(cut < 0 ? body : body.slice(0, cut));
      const attrs = cut < 0 ? "" : body.slice(cut);
      on.open?.(name, (wanted) => {
        for (const m of attrs.matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) if (local(m[1]!) === wanted) return unescape(m[2] ?? m[3] ?? "");
        return undefined;
      });
      if (selfClosed) on.close?.(name);
    }
    if (on.done?.()) return;
  }
}
