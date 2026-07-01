import type { AppId } from "@/lib/api";
import type { TokenHubProtocolName } from "./types";

export const TOKEN_HUB_APP_PROTOCOLS = {
  codex: ["chat", "responses"],
  claude: ["anthropic", "chat", "responses", "gemini"],
  "claude-desktop": ["anthropic", "chat", "responses", "gemini"],
  gemini: ["gemini"],
  opencode: ["responses", "chat", "anthropic", "gemini"],
  openclaw: ["responses", "chat", "anthropic", "gemini"],
  hermes: ["responses", "chat", "anthropic"],
} satisfies Record<AppId, readonly TokenHubProtocolName[]>;

export const TOKEN_HUB_PROTOCOL_LABELS = {
  chat: "OpenAI Compatible",
  responses: "OpenAI Responses",
  anthropic: "Anthropic",
  gemini: "Google Gemini",
} satisfies Record<TokenHubProtocolName, string>;

export const TOKEN_HUB_OPENCODE_NPM_BY_PROTOCOL = {
  chat: "@ai-sdk/openai-compatible",
  responses: "@ai-sdk/openai",
  anthropic: "@ai-sdk/anthropic",
  gemini: "@ai-sdk/google",
} satisfies Record<TokenHubProtocolName, string>;

export const TOKEN_HUB_OPENCLAW_API_BY_PROTOCOL = {
  chat: "openai-completions",
  responses: "openai-responses",
  anthropic: "anthropic-messages",
  gemini: "google-generative-ai",
} satisfies Record<TokenHubProtocolName, string>;

export const TOKEN_HUB_HERMES_API_MODE_BY_PROTOCOL = {
  chat: "chat_completions",
  responses: "codex_responses",
  anthropic: "anthropic_messages",
  gemini: "gemini",
} satisfies Record<TokenHubProtocolName, string>;

export const TOKEN_HUB_SYNC_APP_IDS = [
  "codex",
  "claude",
  "claude-desktop",
  "gemini",
  "opencode",
  "openclaw",
  "hermes",
] satisfies AppId[];
