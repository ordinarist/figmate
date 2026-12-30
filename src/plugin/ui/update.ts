// A thin bar under the header while a newer version exists. It never gets in the way of the chat.
import type { Update } from "../../shared/protocol.ts";
import { h } from "./dom.ts";

/** What the bar should say after (re)connecting to a bridge of this version. */
export function afterConnect(update: Update | null, bridge: string): Update | null {
  if (!update || update.version === bridge) return null;
  // The bridge came back unchanged. If the installer is still busy, its next message says so.
  return update.state === "installing" ? { ...update, state: "failed" } : update;
}

export function updateBar(root: HTMLElement, on: { install: () => void; notes: (version: string) => void }) {
  return (u: Update | null, busy: boolean, current: string) => {
    root.hidden = !u;
    if (!u) return;
    const text = u.state === "installing" ? `Updating to ${u.version}… This can take a few minutes.`
      : u.state === "failed" ? `The update did not work. You still have ${current}.`
      : `Figmate ${u.version} is available`;
    root.replaceChildren(
      h("span", {}, text),
      ...(u.state === "installing" ? [] : [
        h("button", { onclick: () => on.notes(u.version) }, "What’s new"),
        h("button", { class: "primary", disabled: busy, onclick: on.install, ...(busy ? { tip: "Wait until Claude has finished", "aria-label": "Update" } : {}) }, u.state === "failed" ? "Try again" : "Update"),
      ]));
  };
}
