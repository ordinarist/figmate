// Design rules kept for this file.
import { h } from "./dom.ts";

const MAX = 2000;

export function notesPanel(root: HTMLElement, on: { save: (text: string) => void; close: () => void }) {
  const count = h("small");
  const box = h("textarea", { maxlength: MAX, "aria-label": "File rules", placeholder: "For example:\nSide margins 20, section spacing 48\nSection titles 28, body text 16/24" });
  const draw = () => { count.textContent = `${box.value.length}/${MAX}`; };
  box.oninput = draw;
  root.append(
    h("b", {}, "File rules"), h("p", {}, "Claude follows these in every chat of this file. Write them in any language."), box, count,
    h("div", { class: "actions" }, h("button", { class: "primary", onclick: () => { on.save(box.value); on.close(); } }, "Save"), h("button", { onclick: on.close }, "Cancel")));
  return { open(text: string) { box.value = text; draw(); box.focus(); } };
}

export function proposal(text: string, on: { save: () => void; edit: () => void }): HTMLElement {
  const card = h("div", { class: "proposal" });
  const settle = (note: string) => actions.replaceChildren(h("small", {}, note));
  const actions = h("div", { class: "actions" },
    h("button", { class: "primary", onclick: () => { on.save(); settle("Saved for this file."); } }, "Save"),
    h("button", { onclick: on.edit }, "Edit"),
    h("button", { onclick: () => settle("Skipped.") }, "Skip"));
  card.append(h("b", {}, "Save as file rules?"), h("div", { class: "quote" }, text), actions);
  return card;
}
