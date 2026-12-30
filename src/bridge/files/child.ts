// Started by check.ts with no network, no other files and no other programs. First line of the input: the name. Then the file.
import { FileError } from "./error.ts";
import { readFile } from "./read.ts";

const parts: Buffer[] = [];
for await (const p of process.stdin) parts.push(p as Buffer);
const input = Buffer.concat(parts);
const cut = input.indexOf(10);
let result: unknown;
try {
  result = readFile(JSON.parse(input.toString("utf8", 0, cut)), input.subarray(cut + 1));
} catch (err) {
  result = { error: err instanceof FileError ? err.message : "This file is damaged and could not be read." };
}
process.stdout.write(JSON.stringify(result));
