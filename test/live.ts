// Real Claude login, fake Figma: npm run test:live (uses a little of the plan, about a minute).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateSync } from "node:zlib";
import WebSocket from "ws";
import { checkClaude } from "../src/bridge/claude.ts";
import { WORK_DIR } from "../src/bridge/config.ts";
import { pickWithHaiku } from "../src/bridge/levels.ts";
import { startServer } from "../src/bridge/server.ts";
import { runTool } from "../src/plugin/tools.ts";
import { FakeNode, installFigma } from "./fake-figma.ts";

mkdirSync(WORK_DIR, { recursive: true });
const { figma, page, hero } = installFigma();
Object.assign(figma, { base64Decode: (s: string) => Buffer.from(s, "base64"), createImage: (b: Uint8Array) => ({ hash: `h${b.length}`, getSizeAsync: async () => ({ width: 64, height: 64 }) }) });
const gallery: any = new FakeNode("FRAME", "Giới thiệu", { x: 5000, width: 1440, height: 600 });
page.appendChild(gallery);
const token = "c".repeat(64);
const chatsDir = mkdtempSync(join(tmpdir(), "fcr-"));
const nodes = [{ id: hero.id, name: hero.name, type: hero.type, width: hero.width, height: hero.height }];

async function session(fileId: string) {
  const wss = startServer({ port: 0, token, version: "live", chatsDir, checkClaude, pick: pickWithHaiku });
  await once(wss, "listening");
  const ws = new WebSocket(`ws://127.0.0.1:${(wss.address() as AddressInfo).port}/?token=${token}`);
  let got: any = {}, done = (_: any) => {};
  ws.on("message", async (raw) => {
    const m = JSON.parse(String(raw));
    if (m.type === "status") console.log("đăng nhập:", m.login);
    if (m.type === "error") got.error = m.text;
    if (m.type === "turn_level") got.pickMs = Date.now() - got.start;
    if (m.type === "tool_call") ws.send(JSON.stringify({ type: "tool_result", id: m.id, reply: await runTool(m.name, m.args) }));
    if (m.type === "turn_done") done({ ...got, chatId: m.chatId, ...m.message });
  });
  await once(ws, "open");
  ws.send(JSON.stringify({ type: "hello", fileId }));
  return {
    say: (text: string, more = {}) => new Promise<any>((resolve) => {
      got = { start: Date.now() };
      done = resolve;
      ws.send(JSON.stringify({ type: "chat", chatId: null, text, nodes, tokens: [], images: [], context: { file: "Test", page: { id: page.id, name: page.name } }, level: "auto", effort: "low", ...more }));
    }),
    close() { ws.close(); wss.close(); },
  };
}
const line = (name: string, r: any) => console.log(`\n${name}\n  mức ${r.used?.level}, chọn mức ${r.pickMs} ms, cả lượt ${r.used?.seconds} giây, ${r.used?.toolCalls} thao tác${r.error ? `, LỖI ${r.error}` : ""}\n  ${r.text.replace(/\n+/g, " ").slice(0, 300)}`);

/** Solid colour PNG, so the answer can be checked. */
function png(r: number, g: number, b: number, size = 64): string {
  const table = [...Array(256).keys()].map((n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    let crc = 0xffffffff;
    for (const x of body) crc = table[(crc ^ x) & 255]! ^ (crc >>> 8);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13); head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(size * 3, Buffer.from([r, g, b]))]);
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", head), chunk("IDAT", deflateSync(Buffer.concat(Array(size).fill(row)))), chunk("IEND", Buffer.alloc(0))]).toString("base64");
}

const build = async () => {
  const s = await session(randomUUID());
  const r = await s.say("Nhân đôi frame này thành bản mobile 390px, xếp hai cột thành dọc, lề 16, khoảng cách 24. Đây là file thử, ảnh chụp chỉ có 1 pixel nên không cần chụp.");
  line("Dựng bản mobile (Auto)", r);
  s.close();
  const copy = page.children.find((c) => c !== hero && c !== gallery)!;
  assert.deepEqual([copy.width, copy.layoutMode, copy.paddingLeft, copy.itemSpacing], [390, "VERTICAL", 16, 24]);
  assert.deepEqual([hero.width, hero.layoutMode, hero.children.length], [1440, "HORIZONTAL", 2]);
};
const remember = async () => {
  const fileId = randomUUID();
  let s = await session(fileId);
  const a = await s.say("Ghi nhớ mật hiệu: cá chép 57. Chỉ trả lời: nhớ rồi.", { level: "basic" });
  line("Ghi nhớ (Haiku)", a);
  s.close();
  s = await session(fileId); // as after a restart
  const b = await s.say("Mật hiệu là gì? Chỉ trả lời mật hiệu.", { chatId: a.chatId, level: "balanced" });
  line("Mở lại, đổi sang Sonnet", b);
  assert.match(b.text, /57/);
  // Claude Code has cleaned up the session: only our own copy is left.
  const file = join(chatsDir, fileId, `${a.chatId}.json`);
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), sessionId: randomUUID() }));
  const c = await s.say("Nhắc lại mật hiệu lần nữa.", { chatId: a.chatId, level: "basic" });
  line("Phiên Claude đã mất", c);
  assert.equal(c.error, undefined);
  assert.match(c.text, /57/);
  s.close();
};
const see = async () => {
  const s = await session(randomUUID());
  const r = await s.say("Ảnh này màu gì? Trả lời một từ.", { level: "basic", images: [{ mime: "image/png", data: png(220, 20, 30), thumb: "" }] });
  line("Ảnh dán vào", r);
  assert.match(r.text, /đỏ/i);
  s.close();
};
const place = async () => {
  const photo: any = new FakeNode("RECTANGLE", "Ảnh bìa", { width: 600, height: 400, fills: [{ type: "SOLID", color: { r: 0.8, g: 0.8, b: 0.8 } }] });
  gallery.appendChild(photo);
  const s = await session(randomUUID());
  const data = png(220, 20, 30);
  const r = await s.say("Thêm ảnh này vào vị trí phù hợp", { level: "balanced", images: [{ mime: "image/png", data, thumb: "", original: { mime: "image/png", data, width: 64, height: 64 } }], nodes: [{ id: gallery.id, name: gallery.name, type: "FRAME", width: 1440, height: 600 }] });
  line("Đưa ảnh vào thiết kế", r);
  assert.equal(photo.fills[0].type, "IMAGE");
  s.close();
};
const small = async () => {
  const level = await pickWithHaiku("đổi chữ nút này thành Mua ngay", [{ id: "1", name: "Nút", type: "TEXT", width: 80, height: 20 }], 0, new AbortController().signal);
  console.log("\nAuto cho việc nhỏ:", level);
};
const results = await Promise.allSettled([build(), remember(), see(), place(), small()]);
for (const r of results) if (r.status === "rejected") console.error("\nHỎNG", r.reason);
process.exit(results.every((r) => r.status === "fulfilled") ? 0 : 1);
