// Messages between the plugin UI and the local bridge.
export const PORT = 3947;

export type PickedLevel = "basic" | "balanced" | "deep";
export type Level = "auto" | PickedLevel;
export type Effort = "auto" | "low" | "medium" | "high";
export type Kind = "frame" | "section" | "component" | "instance" | "group" | "text" | "image" | "shape";

export interface NodeRef {
  id: string;
  name: string;
  type: string;
  width?: number;
  height?: number;
  kind?: Kind;
  /** Sits directly on the page (or in a section). */
  top?: boolean;
  /** Name of the nearest frame around it. */
  parentName?: string;
  /** How the message text mentions it, such as "@Nút (2)". */
  label?: string;
}

export interface TokenRef {
  id: string;
  name: string;
  type: "variable" | "text" | "color" | "effect" | "grid";
  value?: string;
}

export interface FileContext {
  file: string;
  page: { id: string; name: string };
}

export interface ImageInput {
  mime: string;
  /** base64, without the data: prefix */
  data: string;
  /** Small data: URL kept in the history */
  thumb: string;
  /** Full quality, in a format Figma accepts, for use in the design */
  original?: { mime: string; data: string; width: number; height: number };
}

/** A picture the user attached, by its number within the chat. */
export interface ChatImage {
  number: number;
  mime: string;
  width: number;
  height: number;
}

export type FileKind = "pdf" | "word" | "excel" | "text";
/** A document the user attached, by its number within the chat. */
export interface ChatFile {
  number: number;
  name: string;
  kind: FileKind;
  pages?: number;
}

export interface Used {
  auto: boolean;
  level: PickedLevel;
  seconds: number;
  toolCalls: number;
}

export type Severity = "high" | "medium" | "low";
export interface Point {
  severity: Severity;
  title: string;
  problem?: string;
  fix: string;
  node?: NodeRef;
}
/** Suggestions the user can tick and send to be fixed. */
export interface Points {
  id: string;
  items: Point[];
  /** Positions already sent to be fixed. */
  sent: number[];
}

export interface ChatMessage {
  role: "user" | "assistant" | "error";
  text: string;
  at: string;
  nodes?: NodeRef[];
  thumbs?: string[];
  images?: number[];
  files?: ChatFile[];
  steps?: Array<{ text: string; ok: boolean }>;
  frames?: NodeRef[];
  points?: Points;
  /** Part of a review, which the Claude of this chat did not see. */
  review?: boolean;
  used?: Used;
}

export interface Chat {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  sessionId: string | null;
  level: Level;
  effort: Effort;
  lastLevel: PickedLevel | null;
  messages: ChatMessage[];
  images?: ChatImage[];
  files?: ChatFile[];
}
export type ChatInfo = Pick<Chat, "id" | "title" | "updatedAt">;

export type ToolReply =
  | { ok: true; value: unknown; image?: string }
  | { ok: false; error: string };

export interface ClaudeStatus {
  login: "ok" | "none" | "api_key" | "error" | "missing";
  plan?: string;
  /** Of the Claude Code on this computer */
  version?: string;
  /** It works, but may use older models */
  older?: boolean;
}

export type ToBridge =
  | { type: "hello"; fileId: string }
  | { type: "chat"; chatId: string | null; text: string; nodes: NodeRef[]; tokens: TokenRef[]; images: ImageInput[]; /** Ids of files that passed file_check */ files?: string[]; context: FileContext; level: Level; effort: Effort; review?: boolean; fix?: { list: string; items: number[] } }
  | { type: "stop" }
  /** Read a file before it is sent, so problems show while the user can still remove it. */
  | { type: "file_check"; id: string; name: string; data: string }
  | { type: "file_drop"; id: string }
  | { type: "tool_result"; id: number; reply: ToolReply }
  | { type: "chat_open"; chatId: string }
  | { type: "chat_delete"; chatId: string }
  | { type: "chat_rename"; chatId: string; title: string }
  | { type: "turn_frames"; chatId: string; frames: NodeRef[] }
  | { type: "conventions_save"; text: string }
  | { type: "status_check" }
  /** Install the version that was offered. */
  | { type: "update" };

export interface Update {
  version: string;
  state: "available" | "installing" | "failed";
}

export interface TurnUsage {
  seconds: number;
  toolCalls: number;
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
}

export type ToUi =
  | { type: "ready"; version: string }
  | ({ type: "update" } & Update)
  | ({ type: "status" } & ClaudeStatus)
  /** The answer to status_check, once GitHub was asked too. */
  | { type: "checked"; update: "latest" | "available" | "unknown" | "off" }
  | { type: "file_checked"; id: string; error: string }
  | { type: "file_checked"; id: string; error?: undefined; kind: FileKind; pages: number | null; notes: string[] }
  | { type: "chats"; items: ChatInfo[]; running: string | null }
  | { type: "chat_opened"; chat: Chat }
  | { type: "conventions"; text: string }
  | { type: "conventions_proposed"; chatId: string; text: string }
  | { type: "turn_started"; chatId: string }
  | { type: "turn_level"; chatId: string; auto: boolean; level: PickedLevel }
  | { type: "text"; chatId: string; text: string }
  | { type: "text_break"; chatId: string }
  | { type: "tool_call"; chatId: string; id: number; name: string; args: Record<string, unknown> }
  | { type: "limit"; window: string; percent: number | null; resetsAt: number | null }
  /** The message was not taken, so no turn started. */
  | { type: "refused"; text: string }
  | { type: "error"; chatId?: string; text: string }
  | { type: "turn_done"; chatId: string; message: ChatMessage | null };
