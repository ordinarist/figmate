// Checks pictures by their content, and removes what a camera or editor wrote into them: place, device, author.

export interface Picture { mime: "image/png" | "image/jpeg" | "image/webp"; width: number; height: number; data: Buffer }

const PNG = Buffer.from("89504e470d0a1a0a", "hex");
/** What is needed to draw the picture with the right colours. */
const PNG_KEEP = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "gAMA", "cHRM", "sRGB", "iCCP", "cICP", "sBIT", "pHYs"]);

function png(b: Buffer): Picture {
  const kept: Buffer[] = [PNG];
  let width = 0, height = 0;
  for (let p = 8; ;) {
    const size = b.readUInt32BE(p), type = b.toString("latin1", p + 4, p + 8), end = p + 12 + size;
    if (end > b.length) throw new Error("cut off");
    if (p === 8) {
      if (type !== "IHDR") throw new Error("no header");
      [width, height] = [b.readUInt32BE(p + 8), b.readUInt32BE(p + 12)];
    }
    if (PNG_KEEP.has(type)) kept.push(b.subarray(p, end));
    p = end;
    if (type === "IEND") return { mime: "image/png", width, height, data: Buffer.concat(kept) };
  }
}

/** Which way up the photo is; 1 is "as stored". */
function orientation(exif: Buffer): number {
  try {
    const t = exif.subarray(6);
    const le = t.toString("latin1", 0, 2) === "II";
    const u16 = (o: number) => (le ? t.readUInt16LE(o) : t.readUInt16BE(o)), u32 = (o: number) => (le ? t.readUInt32LE(o) : t.readUInt32BE(o));
    const dir = u32(4);
    for (let i = 0; i < u16(dir); i++) if (u16(dir + 2 + i * 12) === 0x0112) { const v = u16(dir + 2 + i * 12 + 8); return v >= 1 && v <= 8 ? v : 1; }
  } catch { /* damaged: treat as upright */ }
  return 1;
}
const upright = (turn: number) => Buffer.concat([Buffer.from("ffe10022", "hex"), Buffer.from("Exif\0\0MM\0*", "latin1"), Buffer.from([0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, turn, 0, 0, 0, 0, 0, 0])]);

function jpeg(b: Buffer): Picture {
  const kept: Buffer[] = [b.subarray(0, 2)];
  let width = 0, height = 0, turn = 1, turnAt = -1;
  for (let p = 2; ;) {
    if (b.readUInt8(p) !== 0xff) throw new Error("bad marker");
    const m = b.readUInt8(p + 1);
    if (m === 0xff) { p++; continue; } // padding
    if (m === 0xd9) { kept.push(b.subarray(p, p + 2)); break; } // anything after the end is dropped
    const end = p + 2 + b.readUInt16BE(p + 2), part = b.subarray(p, end);
    if (end > b.length) throw new Error("cut off");
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) [height, width] = [b.readUInt16BE(p + 5), b.readUInt16BE(p + 7)];
    if (m === 0xe1 && part.toString("latin1", 4, 8) === "Exif" && turnAt < 0) { turn = orientation(part.subarray(4)); turnAt = kept.length; }
    const app = m >= 0xe0 && m <= 0xef;
    const colour = m === 0xe0 || m === 0xee || (m === 0xe2 && part.toString("latin1", 4, 15) === "ICC_PROFILE");
    if ((!app || colour) && m !== 0xfe) kept.push(part);
    p = end;
    if (m !== 0xda) continue;
    while (!(b.readUInt8(p) === 0xff && b.readUInt8(p + 1) !== 0 && !(b.readUInt8(p + 1) >= 0xd0 && b.readUInt8(p + 1) <= 0xd7))) p++;
    kept.push(b.subarray(end, p));
  }
  if (turn > 1) kept.splice(turnAt, 0, upright(turn));
  if (turn >= 5) [width, height] = [height, width];
  return { mime: "image/jpeg", width, height, data: Buffer.concat(kept) };
}

function webp(b: Buffer): Picture {
  const kind = b.toString("latin1", 12, 16);
  const [width, height] = kind === "VP8X" ? [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1]
    : kind === "VP8L" ? [(b.readUInt32LE(21) & 0x3fff) + 1, ((b.readUInt32LE(21) >>> 14) & 0x3fff) + 1]
    : kind === "VP8 " ? [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff] : [0, 0];
  return { mime: "image/webp", width, height, data: b };
}

/** For data that was checked before. */
export const pictureType = (b: Buffer): Picture["mime"] => (b.subarray(0, 8).equals(PNG) ? "image/png" : b.readUInt16BE(0) === 0xffd8 ? "image/jpeg" : "image/webp");

/** Null when it is not really a picture of this type, or larger than maxSide. */
export function checkPicture(mime: unknown, base64: unknown, maxSide: number): Picture | null {
  if (typeof base64 !== "string") return null;
  const b = Buffer.from(base64, "base64");
  try {
    const p = b.subarray(0, 8).equals(PNG) ? png(b) : b.readUInt16BE(0) === 0xffd8 ? jpeg(b) : b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP" ? webp(b) : null;
    return p && p.mime === mime && p.width > 0 && p.height > 0 && Math.max(p.width, p.height) <= maxSide ? p : null;
  } catch {
    return null;
  }
}
