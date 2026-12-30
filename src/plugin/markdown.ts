// Small and safe: all text is escaped, and only the marks below become tags.
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const MARKS = /`([^`]+)`|(!?)\[([^\]]+)\]\(([^()\s]+(?:\([^()\s]*\)[^()\s]*)*)\)|\*\*(.+?)\*\*|(https?:\/\/[^\s<>"'`|)]*[^\s<>"'`|).,;:!?])/g;
const web = (url: string, text: string) => `<button class="url" data-url="${esc(url)}" data-tip="${esc(url)}">${text}</button>`;

/** Links are buttons: a real link would replace the plugin's own page. */
function link(whole: string, picture: boolean, text: string, to: string): string {
  if (/^https?:\/\//i.test(to)) return web(to, esc(text));
  const id = /^layer:([\w:;-]+)$/.exec(to)?.[1];
  if (!id) return esc(whole);
  return picture
    ? `<button class="preview" data-node="${id}" data-tip="Click to show it">${esc(text)}</button>`
    : `<button class="ref" data-node="${id}" data-tip="Click to show it"><i class="kind" aria-hidden="true">#</i><span>${esc(text)}</span></button>`;
}

function inline(s: string): string {
  let html = "", at = 0;
  for (const m of s.matchAll(MARKS)) {
    const [whole, code, bang, text, to, bold, url] = m;
    html += esc(s.slice(at, m.index));
    html += code ? `<code>${esc(code)}</code>` : text ? link(whole, bang === "!", text, to!) : bold ? `<b>${inline(bold)}</b>` : web(url!, esc(url!));
    at = m.index! + whole.length;
  }
  return html + esc(s.slice(at));
}

const cells = (row: string) => row.trim().replace(/^\||(?<!\\)\|$/g, "").split(/(?<!\\)\|/).map((c) => inline(c.trim().replace(/\\\|/g, "|")));

export function markdown(src: string): string {
  const lines = src.split("\n");
  let html = "";
  let list = "";
  const close = () => { if (list) html += `</${list}>`; list = ""; };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (line.includes("|") && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(lines[i + 1] ?? "") && lines[i + 1]!.includes("|")) {
      close();
      const head = cells(line);
      html += `<div class="table"><table><tr>${head.map((c) => `<th>${c}</th>`).join("")}</tr>`;
      for (i += 2; i < lines.length && lines[i]!.includes("|"); i++) {
        const row = cells(lines[i]!);
        html += `<tr>${head.map((_, k) => `<td>${row[k] ?? ""}</td>`).join("")}</tr>`;
      }
      i--;
      html += "</table></div>";
      continue;
    }
    const item = /^\s*(?:([-*])|\d+[.)])\s+(.*)$/.exec(line);
    if (item) {
      const tag = item[1] ? "ul" : "ol";
      if (list !== tag) { close(); html += `<${tag}>`; list = tag; }
      html += `<li>${inline(item[2]!)}</li>`;
      continue;
    }
    if (!line.trim()) continue;
    close();
    const head = /^#{1,6}\s+(.*)$/.exec(line);
    html += head ? `<p><b>${inline(head[1]!)}</b></p>` : `<p>${inline(line)}</p>`;
  }
  close();
  return html;
}
