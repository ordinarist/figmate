# Giao diện hằng ngày (0.2.0) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Người dùng không rành kỹ thuật mở Figma là chat được, có nhiều chat được lưu, layer dễ nhận ra, tự điền và mức AI dễ hiểu.

**Architecture:** Cầu nối Node trở thành nơi giữ chat và trạng thái lượt chạy; plugin chỉ hiển thị và thao tác Figma. Mọi trao đổi đi qua `src/shared/protocol.ts`. Giao diện tách thành các file nhỏ, phần logic thuần tách riêng để test bằng Node.

**Tech Stack:** TypeScript, Node ≥ 22.18, `@anthropic-ai/claude-agent-sdk` 0.3.358, `ws`, `esbuild`, Figma Plugin API. Không thêm thư viện.

**Spec:** `docs/superpowers/specs/2026-12-29-giao-dien-hang-ngay-design.md`

## Global Constraints

- Làm trên nhánh `giai-doan-2a`. Không push, không có remote.
- Không thêm dependency; phiên bản giữ khoá chính xác.
- Claude chỉ có tool Figma: `tools: []`, `settingSources: []`, `strictMcpConfig`, `permissionMode: "dontAsk"`.
- Chữ trên giao diện bằng tiếng Việt; mã và chú thích bằng tiếng Anh.
- Tên mức đúng nguyên văn: `Auto`, `Cơ bản (Haiku)`, `Cân bằng (Sonnet)`, `Chuyên sâu (Opus)`; `Nhanh`, `Vừa`, `Kỹ`.
- Không log nội dung chat, email, tên tổ chức, mã bí mật.
- Cuối mỗi task: `npm run typecheck` và `npm test` đều qua, rồi commit.

## Review Focus

1. Gõ tiếng Việt bằng bộ gõ rồi Enter khi danh sách tự điền đang mở: không gửi, không chọn nhầm (Task 6).
2. Phiên Claude cũ đã bị dọn: chat vẫn tiếp tục, không báo lỗi (Task 2).
3. Đóng plugin giữa lượt: phần đã trả lời vẫn còn khi mở lại (Task 2).
4. Hai cửa sổ cùng một file cùng gửi tin: chỉ một lượt chạy, bên kia được báo (Task 2).
5. File chat hỏng: các chat khác vẫn hiện (Task 1).

## Cấu trúc file

| File | Trách nhiệm |
|---|---|
| `src/shared/protocol.ts` | Kiểu dữ liệu và thông điệp chung |
| `src/bridge/chats.ts` (mới) | Đọc/ghi chat và quy ước |
| `src/bridge/levels.ts` (mới) | Mức AI, effort, Auto |
| `src/bridge/claude.ts` (mới) | Kiểm đăng nhập |
| `src/bridge/server.ts`, `turn.ts`, `prompt.ts`, `tools.ts` | Sửa theo giao thức mới |
| `src/plugin/layers.ts` (mới) | Loại layer, đường dẫn, tìm kiếm |
| `src/plugin/build.ts` (mới) | Hàm dựng khung cho Claude |
| `src/plugin/ui/*.ts` (mới, thay `ui.ts`) | `main`, `chat`, `list`, `composer`, `picker`, `status`, `text` (logic thuần) |
| `install.sh`, `scripts/install.mjs`, `scripts/pack.mjs` (mới) | Cài và đóng gói |

---

### Task 1: Kho chat và giao thức

**Files:** Create `src/bridge/chats.ts`, `test/chats.test.ts`; Modify `src/shared/protocol.ts`

**Interfaces — Produces:**

```ts
// protocol.ts
type Level = "auto" | "basic" | "balanced" | "deep";
type Effort = "auto" | "low" | "medium" | "high";
type Kind = "frame" | "section" | "component" | "instance" | "group" | "text" | "image" | "shape";
interface NodeRef { id; name; type; width?; height?; kind?: Kind; top?: boolean; parentName?: string; label?: string }
interface TokenRef { id: string; name: string; type: "variable" | "text" | "color" | "effect" | "grid"; value?: string }
interface ChatMessage { role: "user" | "assistant" | "error"; text: string; at: string; nodes?: NodeRef[]; thumbs?: string[]; steps?: { text: string; ok: boolean }[]; frames?: NodeRef[]; used?: { auto: boolean; level: Exclude<Level,"auto">; seconds: number; toolCalls: number } }
interface Chat { id: string; title: string; createdAt: string; updatedAt: string; sessionId: string | null; level: Level; effort: Effort; lastLevel: Exclude<Level,"auto"> | null; messages: ChatMessage[] }
type ChatInfo = Pick<Chat, "id" | "title" | "updatedAt">;

type ToBridge =
  | { type: "hello"; fileId: string }
  | { type: "chat"; chatId: string | null; text; nodes: NodeRef[]; tokens: TokenRef[]; images: { mime: string; data: string; thumb: string }[]; context: FileContext; level: Level; effort: Effort }
  | { type: "stop" } | { type: "tool_result"; id: number; reply: ToolReply }
  | { type: "chat_open" | "chat_delete"; chatId: string } | { type: "chat_rename"; chatId: string; title: string }
  | { type: "turn_frames"; chatId: string; frames: NodeRef[] }
  | { type: "conventions_save"; text: string } | { type: "status_check" };
type ToUi =
  | { type: "ready"; version: string }
  | { type: "status"; login: "ok" | "none" | "api_key" | "error"; plan?: string }
  | { type: "chats"; items: ChatInfo[]; running: string | null }
  | { type: "chat_opened"; chat: Chat } | { type: "conventions"; text: string }
  | { type: "conventions_proposed"; chatId: string; text: string }
  | { type: "turn_started"; chatId: string } | { type: "turn_level"; chatId: string; auto: boolean; level: Exclude<Level,"auto"> }
  | { type: "text"; chatId: string; text: string } | { type: "text_break"; chatId: string }
  | { type: "tool_call"; chatId: string; id: number; name: string; args: Record<string, unknown> }
  | { type: "limit"; window: string; percent: number | null; resetsAt: number | null }
  | { type: "error"; chatId?: string; text: string } | { type: "turn_done"; chatId: string; message: ChatMessage | null };

// chats.ts
class ChatStore {
  constructor(root: string, fileId: string);           // throws unless fileId is a UUID
  list(): ChatInfo[];                                   // newest first
  get(chatId: string): Chat | null;                     // null when missing, corrupt or not a UUID
  create(firstText: string, level: Level, effort: Effort): Chat;
  save(chat: Chat): void;                               // sets updatedAt; temp file + rename; mode 0600
  rename(chatId: string, title: string): void;          // trimmed, max 80; empty is ignored
  remove(chatId: string): Chat | null;                  // returns the removed chat
  conventions(): string;
  saveConventions(text: string): void;                  // trimmed, max 2000
}
```

- [ ] **Step 1: Viết test hỏng** trong `test/chats.test.ts`, mỗi test dùng thư mục tạm:
  - `"a chat survives a new store"`: `create("Làm bản mobile …" dài 60 ký tự, "auto", "auto")` → `title.length <= 41` và kết thúc bằng `…`; `new ChatStore(root, fileId).get(id)` bằng chat đã tạo; `statSync(file).mode & 0o777 === 0o600`.
  - `"newest first, and a corrupt file hides only itself"`: tạo A, B, lưu lại A, ghi `"{"` vào `<uuid>.json` → `list().map(c => c.id)` là `[A.id, B.id]`.
  - `"ids cannot leave the folder"`: `new ChatStore(root, "../x")` ném lỗi; `get("../../token") === null`; `remove("../../token") === null`.
  - `"conventions are trimmed to 2000"`: lưu 3000 ký tự → `conventions().length === 2000`.
- [ ] **Step 2:** `node --test test/chats.test.ts` → FAIL (không tìm thấy module).
- [ ] **Step 3:** Thêm kiểu vào `protocol.ts` cạnh kiểu cũ (Task 2 mới bỏ kiểu cũ) và viết `chats.ts`. Quy ước lưu ở `<root>/<fileId>/conventions.md`; thư mục 0700.
- [ ] **Step 4:** Chạy lại → PASS. Typecheck, toàn bộ test qua.
- [ ] **Step 5:** Commit `Lưu nhiều chat trên máy`.

### Task 2: Cầu nối chạy theo chat

**Files:** Modify `src/shared/protocol.ts` (bỏ kiểu cũ), `src/bridge/server.ts`, `turn.ts`, `prompt.ts`, `main.ts`; Test `test/bridge.test.ts`

**Interfaces:**
- Consumes: `ChatStore`, thông điệp ở Task 1.
- Produces:

```ts
// turn.ts
interface TurnInput { chat: Chat; prompt: string; images: { mime: string; data: string }[]; level: Exclude<Level,"auto">; effort: Effort }
type TurnEvent = { type: "text"; text: string } | { type: "text_break" } | { type: "limit"; … } | { type: "session"; sessionId: string } | { type: "error"; text: string };
runTurn(input: TurnInput, call: CallPlugin, emit: (e: TurnEvent) => void, abort: AbortController): Promise<TurnUsage | null>
// prompt.ts
buildPrompt(text: string, nodes: NodeRef[], tokens: TokenRef[], context: FileContext, conventions: string): string
withHistory(prompt: string, messages: ChatMessage[]): string   // last 20 messages in <earlier_conversation>, escaped
// server.ts: ServerOptions thêm chatsDir: string, version: string,
//   pick?: PickLevel (Task 3), checkClaude?: () => Promise<ClaudeStatus> (Task 4), forget?: (sessionId: string) => Promise<void>
```

- [ ] **Step 1: Viết test hỏng** (dùng `run` giả như test hiện có):
  - `"hello lists chats; a message creates one and stores both sides"`: sau `turn_done`, mở kết nối mới, `chat_open` trả 2 tin `["user","assistant"]` đúng chữ.
  - `"closing the plugin mid-turn keeps what was said"`: `run` phát `"một phần"` rồi chờ tool; đóng socket; kết nối lại → tin assistant có `"một phần"`.
  - `"one turn per file across windows"`: hai kết nối cùng `fileId`; bên hai gửi tin khi bên một đang chạy → nhận `error`, và `run` chỉ được gọi 1 lần. Hai `fileId` khác nhau → 2 lần.
  - `"a running chat cannot be deleted"`: `chat_delete` khi đang chạy → `error`, chat còn trong danh sách. Sau khi xong thì xoá được và `forget` được gọi với đúng `sessionId`.
  - `"messages before hello are refused"`: gửi `chat` trước `hello` → `error`.
  - `"a lost Claude session falls back to the saved text"`: `run` lần đầu ném `Error("No conversation found")` khi `chat.sessionId` có giá trị → được gọi lần hai với `chat.sessionId === null` và `prompt` chứa tin nhắn cũ; không có `error` gửi sang UI.
  - `"layer, token and convention text cannot break out"`: mở rộng test cũ cho cả ba nguồn.
  - Cập nhật test 0.1.0 theo kiểu mới, giữ nguyên các khẳng định về mã bí mật, tool và biến môi trường.
- [ ] **Step 2:** `node --test test/bridge.test.ts` → FAIL.
- [ ] **Step 3:** Viết phần `server.ts`. Khoá lượt chạy theo `fileId` ở cấp server. Mỗi `text_break`, `tool_call` và kết thúc lượt đều `save`. Đóng socket thì huỷ lượt như hiện nay.
- [ ] **Step 4:** Viết phần `turn.ts`: `runTurn` ném lại lỗi "No conversation found" cho server xử lý; có ảnh thì truyền prompt dạng `AsyncIterable<SDKUserMessage>` với khối `image` base64 đứng trước khối `text`. Bản này map `basic|balanced|deep` → `haiku|sonnet|opus`.
- [ ] **Step 5:** Test, typecheck qua. Commit `Cầu nối giữ và tiếp tục nhiều chat`.

### Task 3: Mức AI và Auto

**Files:** Create `src/bridge/levels.ts`, `test/levels.test.ts`; Modify `server.ts`, `turn.ts`

**Interfaces — Produces:**

```ts
const MODEL: Record<Exclude<Level,"auto">, "haiku" | "sonnet" | "opus">;
effortFor(e: Effort): "low" | "medium" | "high";                       // auto → medium
type PickLevel = (text: string, nodes: NodeRef[], images: number, signal: AbortSignal) => Promise<Exclude<Level,"auto"> | null>;
resolveLevel(asked: Level, last: Exclude<Level,"auto"> | null, pick: () => ReturnType<PickLevel>, timeoutMs = 8000): Promise<{ level: Exclude<Level,"auto">; auto: boolean }>
pickWithHaiku: PickLevel;
```

- [ ] **Step 1: Viết test hỏng** cho `resolveLevel`:
  - chọn tay `"basic"` khi `last` là `"deep"` → `basic`, `auto: false`, không gọi `pick`.
  - auto, `pick` → `"basic"`, `last` `"deep"` → `deep`. `last` null → `basic`.
  - `pick` ném lỗi, trả `null`, hoặc không trả lời với `timeoutMs = 20` → `balanced` (hoặc `last` nếu cao hơn).
  - trong `bridge.test.ts`: bấm `stop` khi `pick` chưa xong → có `turn_done`, `run` không được gọi.
- [ ] **Step 2:** Chạy → FAIL.
- [ ] **Step 3:** Viết `levels.ts`. `pickWithHaiku` gọi `query` với `tools: []`, `maxTurns: 1`, effort `low`, `persistSession: false`, `outputFormat` JSON schema `{ level: enum }`; prompt chỉ có tin nhắn, số ảnh, và loại + kích thước layer. `last` lấy từ `chat.lastLevel`, cập nhật sau khi chọn.
- [ ] **Step 4:** Test, typecheck qua. Commit `Bốn mức AI, có Auto`.

### Task 4: Trạng thái Claude Code

**Files:** Create `src/bridge/claude.ts`, `test/claude.test.ts`; Modify `server.ts`

**Interfaces — Produces:**

```ts
type ClaudeStatus = { login: "ok" | "none" | "api_key" | "error"; plan?: string };
parseStatus(stdout: string): ClaudeStatus;
claudePath(): string;                      // bundled binary, resolved with createRequire from the SDK's platform package
checkClaude(): Promise<ClaudeStatus>;      // execFile(claudePath(), ["auth","status"], { env: claudeEnv(process.env), timeout: 10_000 })
```

- [ ] **Step 1: Viết test hỏng** cho `parseStatus`: `{"loggedIn":true,"authMethod":"claude.ai","subscriptionType":"max","email":"a@b.c"}` → đúng bằng `{ login: "ok", plan: "max" }`; `{"loggedIn":false,"authMethod":"none"}` → `none`; đã đăng nhập với `authMethod` khác `"claude.ai"` → `api_key`; `"oops"` → `error`. Test `existsSync(claudePath())`.
- [ ] **Step 2:** Chạy → FAIL. **Step 3:** Viết `claude.ts`; lệnh thoát mã 1 khi chưa đăng nhập nên vẫn đọc stdout khi `execFile` báo lỗi. Server gửi `status` sau `hello` và khi nhận `status_check`.
- [ ] **Step 4:** Test, typecheck qua. Commit `Báo tình trạng đăng nhập Claude`.

### Task 5: Phần chạy trong Figma

**Files:** Create `src/plugin/layers.ts`, `src/plugin/build.ts`; Modify `src/plugin/code.ts`, `tools.ts`, `src/bridge/tools.ts`, `prompt.ts`, `test/fake-figma.ts`; Test `test/plugin.test.ts`

**Interfaces — Produces:**

```ts
// layers.ts
kindOf(n: any): Kind;                                    // image = visible IMAGE fill on a non-frame layer
layerRef(n: any): NodeRef;                               // nodeRef + kind, top, parentName
searchLayers(page: any, query: string, limit = 8): NodeRef[]   // top-level frames, then nested frames/components, then the rest; accent-insensitive
searchTokens(query: string, limit = 8): Promise<TokenRef[]>
fold(s: string): string;                                 // lower case, no Vietnamese marks, đ → d
fileId(): string;                                        // root plugin data "fileId", created with a UUID v4 when missing
// build.ts, given to Claude as helpers.*
frame(name, direction: "HORIZONTAL" | "VERTICAL", opts?: { parent?; gap?; padding?: number | [t, r, b, l]; fillWidth?: boolean; align?; cross? }): FrameNode
text(node, opts: { parent?; size?; fillWidth?: boolean; align? }): Promise<TextNode>   // loads fonts, wraps when fillWidth
place(parent, node, x, y, index?): void                  // absolute, relative to parent, correct for rotated layers
cloneOf(originalId: string): Promise<SceneNode>          // from the map clone_frame records; clear error when unknown
```

Thông điệp UI ⇄ sandbox: `search {seq, trigger: "@" | "{", query}` → `results {seq, items}`; `goto {id}` → `goto_failed {id}` khi layer đã mất; `resize`, `collapse {on}`; `turn_end` → `new_frames {frames}`; `init` → thêm `fileId`.

- [ ] **Step 1: Viết test hỏng:**
  - `kindOf`: đủ 8 loại, gồm RECTANGLE có fill ảnh → `image`, FRAME có fill ảnh → `frame`.
  - `searchLayers(page, "tieu de")` tìm được layer "Tiêu đề"; frame ngoài cùng khớp tên đứng đầu; không quá 8.
  - `fileId()` gọi hai lần trả cùng một UUID.
  - `cloneOf(<id con của hero>)` sau `clone_frame` trả đúng layer cùng vị trí trong bản sao; ID lạ → lỗi có chữ `clone_frame`.
  - `helpers.frame("A", "VERTICAL", { parent: hero, gap: 24, padding: 16, fillWidth: true })` → sizing `FILL x HUG`, gap 24, bốn padding 16.
  - sau lượt có `clone_frame`, danh sách frame mới gồm đúng bản sao.
- [ ] **Step 2:** Chạy → FAIL.
- [ ] **Step 3:** Viết `layers.ts`, `build.ts`, nối vào `code.ts`. Kích thước cửa sổ lưu `figma.clientStorage` khoá `window`; không truyền `position` cho `showUI`. Frame mới = con trực tiếp của trang (hoặc section) có sau lượt mà trước lượt không có.
- [ ] **Step 4:** Mô tả các helper trong tool `run_figma_code`; trong system prompt, dặn dùng chúng thay vì tự viết lại, và gọi layer trong bản sao bằng `cloneOf`.
- [ ] **Step 5:** Test, typecheck qua. Commit `Nhận loại layer, tìm kiếm và hàm dựng khung`.

### Task 6: Giao diện

**Files:** Create `src/plugin/ui/{main,chat,list,composer,picker,status,text}.ts`, `test/ui.test.ts`; Modify `src/plugin/ui.html`, `scripts/build.mjs`; Delete `src/plugin/ui.ts`

**Interfaces — Produces (`text.ts`, logic thuần):**

```ts
trigger(value: string, caret: number): { char: "@" | "{" | "/"; query: string; start: number } | null
insert(value: string, start: number, caret: number, word: string): { value: string; caret: number }   // adds one trailing space
uniqueLabel(name: string, taken: string[]): string      // "Nút", "Nút (2)", "Nút (3)"
summarize(nodes: NodeRef[]): string                     // "12 layer: 8 Chữ, 4 Ảnh"
chipText(n: NodeRef): string                            // "Trang chủ 1920×7202" | "Hero › Tiêu đề"
usedTokens(text: string, tokens: TokenRef[]): TokenRef[]
usedLine(u: NonNullable<ChatMessage["used"]>): string   // "Auto · Chuyên sâu (Opus) · 42 giây · 11 thao tác"
keyAction(e: { key: string; shiftKey: boolean; isComposing: boolean }, menuOpen: boolean): "send" | "accept" | "close" | "up" | "down" | null
```

- [ ] **Step 1: Viết test hỏng** với đúng các chuỗi trên, thêm:
  - `trigger("a@b.com", 7) === null`; `trigger("sửa @Tiêu", 9)` → query `"Tiêu"`, start 4; `trigger("sửa /m", 6) === null`; `trigger("/m", 2).char === "/"`.
  - `keyAction({ key: "Enter", isComposing: true, shiftKey: false }, true) === null` và cũng `null` khi menu đóng; Enter khi menu mở → `accept`; Shift+Enter → `null`.
- [ ] **Step 2:** Chạy → FAIL. **Step 3:** Viết `text.ts` → PASS. Commit.
- [ ] **Step 4:** Dựng giao diện theo spec mục 1–5: đầu cửa sổ (☰, tên chat, ＋, thu nhỏ, chấm trạng thái), danh sách, chat, ô nhập có chip và menu mức AI. Tìm kiếm chờ 150 ms và bỏ kết quả có `seq` cũ. Menu dùng `role="listbox"`, mọi nút có nhãn đọc được, dùng được bằng bàn phím.
- [ ] **Step 5:** Kiểm bằng Chrome ẩn với cầu nối và Figma giả, chụp ở 400×640 và 320×360, sáng và tối: chat trống, đang chạy, danh sách chat, menu `@`, menu mức AI, 12 layer đang chọn, thẻ chưa đăng nhập, đã thu nhỏ. Xem từng ảnh: không tràn, không bị cắt chữ.
- [ ] **Step 6:** Test, typecheck, `npm run build` qua. Commit `Giao diện mới`.

### Task 7: Ảnh và quy ước của file

**Files:** Modify `src/plugin/ui/composer.ts`, `chat.ts`, `ui.html`, `src/bridge/tools.ts`, `server.ts`, `prompt.ts`; Test `test/bridge.test.ts`, `test/ui.test.ts`

**Interfaces — Produces:** tool `propose_conventions({ text })`; `fitSize(w: number, h: number, max: number): { width: number; height: number }` trong `text.ts`.

- [ ] **Step 1: Viết test hỏng:**
  - `fitSize(3136, 1568, 1568)` → `1568×784`; ảnh nhỏ giữ nguyên.
  - server từ chối ảnh thứ 6 và mime `image/svg+xml` bằng `error`, không gọi `run`.
  - lịch sử lưu `thumb`, không lưu `data`.
  - gọi `propose_conventions` → UI nhận `conventions_proposed`, còn `conventions()` chưa đổi; sau `conventions_save`, prompt lượt sau chứa nội dung mới.
- [ ] **Step 2:** Chạy → FAIL. **Step 3:** Viết phần cầu nối; `propose_conventions` xử lý ngay ở cầu nối, không gửi sang Figma.
- [ ] **Step 4:** Viết phần giao diện: dán/kéo ảnh, thu nhỏ bằng canvas, xem trước có nút bỏ; ô sửa quy ước (`/quy-uoc`); thẻ đề xuất có Lưu/Bỏ. Chụp kiểm như Task 6.
- [ ] **Step 5:** Test, typecheck qua. Commit `Ảnh trong chat và quy ước của file`.

### Task 8: Cài đặt, tự chạy, đóng gói

**Files:** Create `install.sh`, `scripts/install.mjs`, `scripts/pack.mjs`, `test/install.test.ts`; Modify `package.json` (script `pack`), `scripts/build.mjs` (nhúng `__VERSION__`), `main.ts`, `.gitignore` (`release/`), `README.md`

**Interfaces — Produces:**

```ts
nodeOk(version: string): boolean                                       // ≥ 22.18.0
plist(o: { node: string; app: string; log: string }): string           // Label local.figma-claude, RunAtLoad, KeepAlive.SuccessfulExit=false, ThrottleInterval 10
```

- [ ] **Step 1: Viết test hỏng:** `nodeOk("22.17.9") === false`, `"22.18.0"` và `"24.1.0"` → `true`; `plist` với đường dẫn chứa `&` vẫn qua `plutil -lint`; `install.mjs --dry-run` với `HOME` tạm in các bước và không tạo file nào.
- [ ] **Step 2:** Chạy → FAIL. **Step 3:** Viết `install.mjs`: các bước theo spec mục 7; giữ `~/.figma-claude/token` và `chats/`; cài vào thư mục tạm rồi mới thay `app/`, để lỗi giữa chừng không làm hỏng bản đang dùng; đăng nhập bằng `claudePath() auth login`. `--remove` chỉ xoá LaunchAgent và `app/`.
- [ ] **Step 4:** `pack.mjs` dùng `git archive v<version>`, dừng nếu chưa có tag. Test trong repo git tạm: zip không chứa `dist/`, `tmp/`, `node_modules/`.
- [ ] **Step 5:** UI so `__VERSION__` với `ready.version`, khác thì hiện thẻ "Vừa có bản mới". README viết lại phần cài và cập nhật.
- [ ] **Step 6:** Test, typecheck qua. Commit `Cài một lệnh và tự chạy khi mở máy`.

### Task 9: Kiểm thật và phát hành 0.2.0

**Files:** Modify `test/live.ts`, `CHANGELOG.md`, `package.json`, `README.md`

- [ ] **Step 1:** Cập nhật và chạy `npm run test:live` với Claude thật, Figma giả: Auto chọn mức và mất bao lâu; tắt cầu nối rồi mở lại, chat vẫn nhớ; đổi Sonnet → Opus giữa chat vẫn nhớ; một ảnh dán vào được mô tả đúng.
- [ ] **Step 2:** Đổi version `0.2.0`, ghi `CHANGELOG.md`, commit `Bản 0.2.0`.
- [ ] **Step 3 (người dùng):** Thử trong Figma thật: nhiều chat và mở lại; `@`, `{` với bộ gõ tiếng Việt; chip các loại; kích thước, vị trí, thu nhỏ; dán ảnh; Cmd+Z; một trang thật bằng Cân bằng (Sonnet) để so với bản Opus.
- [ ] **Step 4:** Sửa lỗi tìm thấy, gộp vào `main`, tag `v0.2.0`, `npm run pack`.
- [ ] **Step 5 (người dùng):** Cài gói zip trên một máy Mac khác, khởi động lại máy, mở Figma và chat mà không mở Terminal.
