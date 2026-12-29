import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { deleteSession } from "@anthropic-ai/claude-agent-sdk";
import { PORT } from "../shared/protocol.ts";
import { checkClaude } from "./claude.ts";
import { HOME_DIR, loadToken, moveOldData, WORK_DIR } from "./config.ts";
import { pickWithHaiku } from "./levels.ts";
import { startServer } from "./server.ts";

moveOldData();
const token = loadToken();
mkdirSync(WORK_DIR, { recursive: true });
const { version } = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
const log = (line: string) => console.log(`${new Date().toLocaleTimeString("vi-VN")}  ${line}`);

const wss = startServer({
  port: PORT,
  token,
  version,
  chatsDir: join(HOME_DIR, "chats"),
  log,
  pick: pickWithHaiku,
  checkClaude,
  forget: (sessionId) => deleteSession(sessionId, { dir: WORK_DIR }),
  // Numbers only, no chat content: used to judge how much of the plan one page costs.
  onTurn: (usage, level) => {
    appendFileSync(join(HOME_DIR, "turns.jsonl"), `${JSON.stringify({ at: new Date().toISOString(), level, ...usage })}\n`);
    log(`Xong một lượt: ${usage.seconds}s, ${usage.toolCalls} lần gọi Figma, ${usage.outputTokens} token đầu ra.`);
  },
});
wss.on("listening", () => log("Figmate đang chạy. Giữ cửa sổ này mở, rồi mở plugin trong Figma. Bấm Ctrl+C để tắt."));
wss.on("error", (err: NodeJS.ErrnoException) => {
  console.error(err.code === "EADDRINUSE" ? "Cầu nối đã chạy ở một cửa sổ khác rồi." : err.message);
  process.exit(1);
});
