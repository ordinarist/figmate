// Pictures pasted or dropped into the message box.
import type { ImageInput } from "../../shared/protocol.ts";
import { h } from "./dom.ts";
import { icon } from "./icons.ts";
import { fitSize } from "./text.ts";

const TYPES = ["image/png", "image/jpeg", "image/webp"];
const MAX = 5;
/** Figma takes PNG and JPEG up to 4096 px. */
const FIGMA = { types: ["image/png", "image/jpeg"], side: 4096, bytes: 10_000_000 };

export const base64 = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(",")[1]!);
  r.onerror = () => reject(r.error);
  r.readAsDataURL(blob);
});

async function read(file: File): Promise<ImageInput> {
  const bitmap = await createImageBitmap(file);
  const paint = (max: number, type: string) => {
    const canvas = h("canvas");
    Object.assign(canvas, fitSize(bitmap.width, bitmap.height, max));
    const g = canvas.getContext("2d")!;
    g.fillStyle = "#fff"; // JPEG has no transparency
    if (type === "image/jpeg") g.fillRect(0, 0, canvas.width, canvas.height);
    g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas;
  };
  const draw = (max: number, type: string, quality: number) => paint(max, type).toDataURL(type, quality);
  /** The file itself when Figma accepts it, otherwise the nearest it does. */
  const original = async () => {
    if (FIGMA.types.includes(file.type) && Math.max(bitmap.width, bitmap.height) <= FIGMA.side && file.size <= FIGMA.bytes) {
      return { mime: file.type, data: await base64(file), width: bitmap.width, height: bitmap.height };
    }
    for (const mime of file.type === "image/jpeg" ? ["image/jpeg"] : ["image/png", "image/jpeg"]) {
      const canvas = paint(FIGMA.side, mime);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, mime, 0.92));
      if (blob && (blob.size <= FIGMA.bytes || mime === "image/jpeg")) return { mime, data: await base64(blob), width: canvas.width, height: canvas.height };
    }
    throw new Error("unreadable");
  };
  const [head, data] = draw(1568, "image/webp", 0.92).split(",") as [string, string];
  return { mime: /data:([^;]+)/.exec(head)![1]!, data, thumb: draw(160, "image/jpeg", 0.7), original: await original() };
}

export function imageTray(root: HTMLElement, area: HTMLElement, on: { change: () => void; error: (text: string) => void; /** Everything that is not a picture */ files: (files: File[]) => void }) {
  let images: ImageInput[] = [];
  const draw = () => {
    root.hidden = !images.length;
    root.replaceChildren(...images.map((i) => h("span", { class: "shot" }, h("img", { src: i.thumb, alt: "Image to send" }),
      h("button", { class: "icon", tip: "Remove image", onclick: () => { images = images.filter((o) => o !== i); draw(); } }, icon("close")))));
    on.change();
  };
  const take = async (all: File[]) => {
    const files = all.filter((f) => f.type.startsWith("image/"));
    if (files.length < all.length) on.files(all.filter((f) => !files.includes(f)));
    for (const f of files) {
      if (!TYPES.includes(f.type)) { on.error("Only PNG, JPEG and WebP images can be attached."); continue; }
      const image = await read(f).catch(() => null);
      if (!image) on.error("This image could not be read.");
      else if (images.length >= MAX) { on.error(`You can attach up to ${MAX} images per message.`); break; }
      else images.push(image);
    }
    draw();
  };
  const filesOf = (d: DataTransfer | null) => [...(d?.files ?? [])];
  area.addEventListener("paste", (e) => {
    const files = filesOf(e.clipboardData);
    // Copied cells or slides bring a picture of themselves beside their text; a file copied in Finder brings its name.
    const text = e.clipboardData!.getData("text/plain").trim();
    if (!files.length || (text && files.every((f) => f.type.startsWith("image/") && !text.includes(f.name)))) return;
    e.preventDefault();
    void take(files);
  });
  document.addEventListener("dragover", (e) => e.preventDefault());
  document.addEventListener("drop", (e) => { e.preventDefault(); if (!area.hidden) void take(filesOf(e.dataTransfer)); });
  root.hidden = true;
  return { take, get: () => images, set(next: ImageInput[]) { images = next; draw(); } };
}
