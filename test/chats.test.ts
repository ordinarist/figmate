import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { ChatStore } from "../src/bridge/chats.ts";

const fresh = () => ({ root: mkdtempSync(join(tmpdir(), "fcr-")), fileId: randomUUID() });

test("a chat survives a new store", () => {
  const { root, fileId } = fresh();
  const chat = new ChatStore(root, fileId).create("Làm bản mobile 390px cho frame này, giữ nhất quán về khoảng cách", "auto", "auto");
  assert.ok(chat.title.length <= 41 && chat.title.endsWith("…"), chat.title);
  assert.deepEqual(new ChatStore(root, fileId).get(chat.id), chat);
  assert.equal(statSync(join(root, fileId, `${chat.id}.json`)).mode & 0o777, 0o600);
});

test("newest first, and a corrupt file hides only itself", async () => {
  const { root, fileId } = fresh();
  const store = new ChatStore(root, fileId);
  const a = store.create("A", "auto", "auto");
  await new Promise((r) => setTimeout(r, 5));
  const b = store.create("B", "auto", "auto");
  await new Promise((r) => setTimeout(r, 5));
  store.save(a);
  writeFileSync(join(root, fileId, `${randomUUID()}.json`), "{");
  writeFileSync(join(root, fileId, `${randomUUID()}.json`), "null");
  assert.deepEqual(store.list().map((c) => c.id), [a.id, b.id]);
});

test("ids cannot leave the folder", () => {
  const { root, fileId } = fresh();
  assert.throws(() => new ChatStore(root, "../x"));
  const store = new ChatStore(root, fileId);
  assert.equal(store.get("../../token"), null);
  assert.equal(store.remove("../../token"), null);
});

test("rename trims, ignores an empty name, and remove returns the chat", () => {
  const { root, fileId } = fresh();
  const store = new ChatStore(root, fileId);
  const { id } = store.create("A", "auto", "auto");
  store.rename(id, `  ${"x".repeat(100)} `);
  assert.equal(store.get(id)!.title, "x".repeat(80));
  store.rename(id, "  ");
  assert.equal(store.get(id)!.title, "x".repeat(80));
  assert.equal(store.remove(id)!.id, id);
  assert.deepEqual(store.list(), []);
});

test("conventions are trimmed to 2000", () => {
  const { root, fileId } = fresh();
  const store = new ChatStore(root, fileId);
  assert.equal(store.conventions(), "");
  store.saveConventions("x".repeat(3000));
  assert.equal(store.conventions().length, 2000);
});
