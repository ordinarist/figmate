// Line icons on a 16 px grid. Constant markup only, never user text.
const PATHS = {
  back: '<path d="M10 3 5 8l5 5"/>',
  compose: '<path d="M13 8.5V13H3V3h4.5"/><path d="m6.5 9.5.4-2L12 2.4l1.6 1.6-5.1 5.1z"/>',
  collapse: '<path d="M13.5 2.5 9.5 6.5M9.5 3v3.5H13M2.5 13.5l4-4M6.5 13V9.5H3"/>',
  expand: '<path d="M9.5 6.5l4-4M10 2.5h3.5V6M6.5 9.5l-4 4M6 13.5H2.5V10"/>',
  pin: '<path d="M6 2.5h4M6.8 2.5v4L4.5 9h7L9.2 6.5v-4M8 9v4.5"/>',
  close: '<path d="m4.5 4.5 7 7M11.5 4.5l-7 7"/>',
  edit: '<path d="m3 13 .7-3L10.5 3.2l2.3 2.3L6 12.3z M9 4.7 11.3 7"/>',
  trash: '<path d="M2.5 4.5h11M6 4.5v-2h4v2M4 4.5l.6 9h6.8l.6-9M6.7 7v4M9.3 7v4"/>',
  customize: '<path d="M2.5 5h6M12 5h1.5M2.5 11H4M7.5 11h6"/><circle cx="10.25" cy="5" r="1.75"/><circle cx="5.75" cy="11" r="1.75"/>',
  clip: '<path d="m13 7.5-5.2 5.2a3 3 0 0 1-4.3-4.3l5.6-5.6a2 2 0 0 1 2.9 2.9l-5.5 5.5a1 1 0 0 1-1.5-1.5l5-5"/>',
  library: '<rect x="2.5" y="5.5" width="11" height="8" rx="1.5"/><path d="M4 3.5h8M5.5 1.5h5M3 12l3-3 2 2 2-1.5 3 2.5"/>',
  chevron: '<path d="m4.5 6.5 3.5 3.5 3.5-3.5"/>',
};

export function icon(name: keyof typeof PATHS): HTMLElement {
  const el = document.createElement("i");
  el.className = "svg";
  el.setAttribute("aria-hidden", "true");
  el.innerHTML = `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">${PATHS[name]}</svg>`;
  return el;
}
