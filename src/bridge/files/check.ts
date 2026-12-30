// Opens attached files in a separate process, so that a harmful one can break nothing but itself.
import { spawn } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
import { join } from "node:path";
import type { ReadFile } from "./read.ts";

export type Checked = ReadFile | { error: string };

const HERE = realpathSync(import.meta.dirname);
const SANDBOX = "/usr/bin/sandbox-exec";
const TIMEOUT = 15_000;

export function checkFile(name: string, bytes: Buffer, { script = join(HERE, "child.ts"), timeout = TIMEOUT } = {}): Promise<Checked> {
  return new Promise((resolve) => {
    const node = [process.execPath, "--permission", `--allow-fs-read=${HERE}`, "--max-old-space-size=384", script];
    // Node can forbid files and programs, macOS also forbids the network.
    const [cmd, ...args] = existsSync(SANDBOX) ? [SANDBOX, "-p", "(version 1)(allow default)(deny network*)", ...node] : node;
    const child = spawn(cmd!, args, { stdio: ["pipe", "pipe", "ignore"], env: {}, cwd: "/", timeout, killSignal: "SIGKILL" });
    const out: Buffer[] = [];
    child.stdout.on("data", (d) => out.push(d));
    child.stdin.on("error", () => {}); // it stopped reading; the exit below says why
    child.on("error", () => resolve({ error: "Figmate could not start reading this file. Try again." }));
    child.on("close", (_code, signal) => {
      try {
        resolve(JSON.parse(Buffer.concat(out).toString("utf8")));
      } catch {
        resolve({ error: signal ? "This file took too long to read, so it was stopped." : "This file is too heavy to read safely." });
      }
    });
    child.stdin.write(`${JSON.stringify(name)}\n`);
    child.stdin.end(bytes);
  });
}
