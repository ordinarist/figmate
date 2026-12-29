// Builds the plugin with this computer's secret baked in. dist/ is not committed.
import { build } from "esbuild";
import { copyFileSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PORT } from "../src/shared/protocol.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const at = (p) => join(root, p);
export const version = JSON.parse(readFileSync(at("package.json"), "utf8")).version;

export async function buildPlugin(out, token, port = PORT) {
  mkdirSync(out, { recursive: true });
  const common = { bundle: true, format: "iife", write: false, logLevel: "warning", charset: "utf8" };
  const code = await build({ ...common, entryPoints: [at("src/plugin/code.ts")], target: "es2017" });
  writeFileSync(join(out, "code.js"), code.outputFiles[0].text);
  const define = { __TOKEN__: JSON.stringify(token), __PORT__: String(port), __VERSION__: JSON.stringify(version) };
  const ui = await build({ ...common, entryPoints: [at("src/plugin/ui/main.ts")], target: "es2020", define });
  const html = readFileSync(at("src/plugin/ui.html"), "utf8");
  writeFileSync(join(out, "ui.html"), html.replace("/*__APP__*/", () => ui.outputFiles[0].text.replace(/<\/script/gi, "<\\/script")), { mode: 0o600 });
  copyFileSync(at("src/plugin/manifest.json"), join(out, "manifest.json"));
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const { loadToken, moveOldData } = await import("../src/bridge/config.ts");
  moveOldData();
  await buildPlugin(at("dist"), loadToken());
  console.log(`Đã build xong bản ${version}. Import file này vào Figma: ${at("dist/manifest.json")}`);
}
