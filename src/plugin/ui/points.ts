// Suggestions the user can tick and send to be fixed.
import type { NodeRef, Points, Severity } from "../../shared/protocol.ts";
import { h } from "./dom.ts";

const LABEL: Record<Severity, string> = { high: "High", medium: "Medium", low: "Low" };

export function pointsList(points: Points, on: { layer: (n: NodeRef) => HTMLElement; fix: (chosen: number[]) => void }) {
  const sent = new Set(points.sent);
  const chosen = new Set(points.items.flatMap((p, i) => (p.severity === "high" && !sent.has(i) ? [i] : [])));
  let ready = false;
  const all = h("button", { onclick: () => {
    const open = points.items.flatMap((_, i) => (sent.has(i) ? [] : [i]));
    const every = open.every((i) => chosen.has(i));
    for (const i of open) every ? chosen.delete(i) : chosen.add(i);
    draw();
  } });
  const fix = h("button", { class: "primary", onclick: () => on.fix([...chosen].sort((a, b) => a - b)) });
  const rows = points.items.map((p, i) => {
    const box = h("input", { type: "checkbox", onchange: () => { box.checked ? chosen.add(i) : chosen.delete(i); draw(); } });
    const el = h("div", { class: "point" },
      h("label", {}, box, h("span", {}, h("i", { class: `severity ${p.severity}` }, LABEL[p.severity]), " ", h("b", {}, p.title))),
      h("div", { class: "more" },
        p.problem && h("p", {}, p.problem),
        h("p", {}, h("b", {}, "Fix: "), p.fix),
        p.node && on.layer(p.node)));
    return { box, el };
  });
  function draw() {
    rows.forEach(({ box, el }, i) => {
      box.checked = chosen.has(i) || sent.has(i);
      box.disabled = sent.has(i);
      el.classList.toggle("sent", sent.has(i));
    });
    const left = points.items.length - sent.size;
    all.hidden = !left;
    all.textContent = chosen.size === left ? "Select none" : "Select all";
    fix.textContent = left ? `Fix ${chosen.size} selected` : "All sent to fix";
    fix.disabled = !ready || !chosen.size;
  }
  draw();
  const n = points.items.length;
  return {
    el: h("div", { class: "points", role: "group", "aria-label": "Suggestions" }, h("small", {}, `${n} suggestion${n === 1 ? "" : "s"}`), ...rows.map((r) => r.el), h("div", { class: "actions" }, all, fix)),
    setReady(on: boolean) { ready = on; draw(); },
    markSent(items: number[]) { for (const i of items) { sent.add(i); chosen.delete(i); } draw(); },
  };
}
