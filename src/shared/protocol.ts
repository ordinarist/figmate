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

/** A picture on its way to the library. All data is base64, without the data: prefix. */
export interface ImageInput {
  /** Full quality, in a format Figma accepts, for use in the design */
  original: { mime: string; data: string };
  /** For Claude: to look at closely, and to tell many apart */
  seen: { mime: string; data: string };
  small: { mime: string; data: string };
  /** Small data: URL for the window and the history */
  thumb: string;
  transparent: boolean;
}

/** A picture kept with one chat, as Figmate did before 0.6.0. */
export interface ChatImage {
  number: number;
  mime: string;
  width: number;
  height: number;
}

export type FileKind = "pdf" | "word" | "excel" | "text";
/** A document the user attached, by its number in the library (before 0.6.0: within the chat). */
export interface ChatFile {
  number: number;
  name: string;
  kind: FileKind;
  pages?: number;
}

/** A picture or document of this Figma file, for all its chats. Numbers are never used twice. */
export interface LibraryItem {
  number: number;
  name: string;
  kind: "image" | FileKind;
  bytes: number;
  at: string;
  width?: number;
  height?: number;
  transparent?: boolean;
  pages?: number;
  /** What to know before using it, such as hidden text */
  notes?: string[];
}
/** Up to this many pictures, Claude sees each one closely right away. */
export const CLOSE_IMAGES = 5;
export const MAX_IMAGES = 20;
export const MAX_FILES = 10;
/** For one file, and for all PDFs of a message: more does not fit in one request to Claude. */
export const MAX_FILE_BYTES = 20 * 1024 * 1024;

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
  /** Attachments from before 0.6.0, numbered within the chat */
  images?: ChatImage[];
  files?: ChatFile[];
  /** The library as this chat's Claude was last told */
  librarySeen?: string;
}
export type ChatInfo = Pick<Chat, "id" | "title" | "updatedAt">;

export type ToolReply =
  | { ok: true; value: unknown; image?: string; /** Library pictures, each with its number and name */ pictures?: Array<{ label: string; mime: string; data: string }> }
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
  | { type: "chat"; chatId: string | null; text: string; nodes: NodeRef[]; tokens: TokenRef[]; /** Library numbers */ attach: number[]; context: FileContext; level: Level; effort: Effort; review?: boolean; fix?: { list: string; items: number[] } }
  | { type: "stop" }
  /** One picture or one document. It is checked, and kept for all chats of the file. */
  | { type: "library_add"; id: string; name: string; image?: ImageInput; data?: string }
  | { type: "library_delete"; numbers: number[] }
  | { type: "library_thumbs"; numbers: number[] }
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
  | { type: "library"; items: LibraryItem[] }
  | { type: "library_added"; id: string; error: string }
  | { type: "library_added"; id: string; error?: undefined; item: LibraryItem }
  | { type: "library_thumb"; number: number; data: string }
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
