// Level and effort menu under the message box.
import type { Effort, Level } from "../../shared/protocol.ts";
import { h } from "./dom.ts";
import { icon } from "./icons.ts";
import { EFFORTS, LEVELS } from "./text.ts";

export function picker(root: HTMLElement, onChange: (v: { level: Level; effort: Effort }) => void) {
  let level: Level = "auto", effort: Effort = "auto";
  const button = h("button", { class: "level", "aria-haspopup": "true", "aria-expanded": "false" });
  const menu = h("div", { class: "menu levels", role: "group", "aria-label": "AI level", hidden: true });
  root.append(button, menu);

  const toggle = (open: boolean) => {
    menu.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    if (open) menu.querySelector<HTMLElement>("[aria-pressed=true]")?.focus();
  };
  const choose = (next: { level?: Level; effort?: Effort }) => {
    level = next.level ?? level;
    effort = next.effort ?? effort;
    draw();
    onChange({ level, effort });
  };
  function draw() {
    button.replaceChildren(LEVELS[level].label + (effort === "auto" ? "" : ` · ${EFFORTS[effort]}`), icon("chevron"));
    button.setAttribute("aria-label", `AI level: ${button.textContent}`);
    button.dataset.tip = "AI level for the next message";
    menu.replaceChildren(
      ...(Object.keys(LEVELS) as Level[]).map((l) =>
        h("button", { class: "option", "aria-pressed": String(l === level), onclick: () => { choose({ level: l }); toggle(false); button.focus(); } },
          h("b", {}, LEVELS[l].label), h("small", {}, LEVELS[l].hint))),
      h("div", { class: "effort" }, h("span", {}, "Thinking"),
        ...(Object.keys(EFFORTS) as Effort[]).map((e) => h("button", { "aria-pressed": String(e === effort), onclick: () => choose({ effort: e }) }, EFFORTS[e]))));
  }
  button.onclick = () => toggle(!!menu.hidden);
  root.onkeydown = (e) => { if (e.key === "Escape" && !menu.hidden) { e.stopPropagation(); toggle(false); button.focus(); } };
  document.addEventListener("pointerdown", (e) => { if (!root.contains(e.target as Node)) toggle(false); });
  draw();

  return {
    get value() { return { level, effort }; },
    set(v: { level: Level; effort: Effort }) { ({ level, effort } = v); draw(); },
  };
}
