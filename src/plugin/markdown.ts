// Small and safe: everything is escaped first, then a few marks are turned into tags.
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const inline = (s: string) => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");

export function markdown(src: string): string {
  let html = "";
  let list = "";
  const close = () => { if (list) html += `</${list}>`; list = ""; };
  for (const line of src.split("\n")) {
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
