// One tooltip for everything with data-tip, on hover and on keyboard focus.
import { h } from "./dom.ts";

export function tooltips() {
  const tip = h("div", { id: "tip", role: "tooltip", hidden: true });
  document.body.append(tip);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let on: HTMLElement | null = null;

  const hide = () => { clearTimeout(timer); on = null; tip.hidden = true; };
  const place = () => {
    if (!on?.isConnected || !on.dataset.tip) return hide();
    tip.textContent = on.dataset.tip;
    tip.hidden = false;
    const a = on.getBoundingClientRect(), t = tip.getBoundingClientRect();
    const below = a.bottom + 6 + t.height < innerHeight;
    tip.style.left = `${Math.max(4, Math.min(innerWidth - t.width - 4, a.left + a.width / 2 - t.width / 2))}px`;
    tip.style.top = `${Math.max(2, below ? a.bottom + 6 : a.top - t.height - 6)}px`;
  };
  const show = (target: EventTarget | null, wait: number) => {
    const el = (target as HTMLElement | null)?.closest?.<HTMLElement>("[data-tip]") ?? null;
    if (el === on) return;
    hide();
    on = el;
    if (el) timer = setTimeout(place, wait);
  };
  document.addEventListener("pointerover", (e) => show(e.target, 350));
  document.addEventListener("focusin", (e) => { if ((e.target as HTMLElement).matches?.(":focus-visible")) show(e.target, 0); });
  document.addEventListener("focusout", hide);
  document.addEventListener("pointerdown", hide);
  document.documentElement.addEventListener("pointerleave", hide);
  document.addEventListener("scroll", hide, true);
}
