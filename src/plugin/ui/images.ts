// Turns a picture the user gives into what the library keeps.
import type { ImageInput } from "../../shared/protocol.ts";
import { h } from "./dom.ts";
import { fitSize } from "./text.ts";

/** Figma takes PNG and JPEG up to 4096 px. */
const FIGMA = { types: ["image/png", "image/jpeg"], side: 4096, bytes: 10_000_000 };

export const base64 = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(",")[1]!);
  r.onerror = () => reject(r.error);
  r.readAsDataURL(blob);
});

export async function prepare(file: File): Promise<ImageInput> {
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
      return { mime: file.type, data: await base64(file) };
    }
    for (const mime of file.type === "image/jpeg" ? ["image/jpeg"] : ["image/png", "image/jpeg"]) {
      const canvas = paint(FIGMA.side, mime);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, mime, 0.92));
      if (blob && (blob.size <= FIGMA.bytes || mime === "image/jpeg")) return { mime, data: await base64(blob) };
    }
    throw new Error("unreadable");
  };
  const copy = (max: number) => {
    const [head, data] = draw(max, "image/webp", 0.92).split(",") as [string, string];
    return { mime: /data:([^;]+)/.exec(head)![1]!, data };
  };
  /** Told to Claude, because a white logo looks like an empty picture. */
  const transparent = file.type !== "image/jpeg" && (() => {
    const c = paint(160, "image/png");
    const px = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    for (let n = 3; n < px.length; n += 4) if (px[n]! < 250) return true;
    return false;
  })();
  try {
    return { original: await original(), seen: copy(1568), small: copy(320), thumb: draw(160, "image/webp", 0.8), transparent };
  } finally {
    bitmap.close();
  }
}
