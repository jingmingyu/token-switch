import type { AppId } from "@/lib/api";
import type { TokenHubProtocolName } from "./types";

export const TOKEN_HUB_APP_PROTOCOLS: Record<
  AppId,
  readonly TokenHubProtocolName[]
> = {
  codex: ["chat", "responses"],
  claude: ["anthropic", "chat", "responses", "gemini"],
  "claude-desktop": ["anthropic", "chat", "responses", "gemini"],
  gemini: ["gemini"],
  opencode: ["responses", "chat", "anthropic", "gemini"],
  openclaw: ["responses", "chat", "anthropic", "gemini"],
  hermes: ["responses", "chat", "anthropic"],
  grokbuild: ["responses"],
  pi: ["chat", "responses", "anthropic", "gemini"],
  kimi: ["chat", "responses", "anthropic", "gemini"],
  dsh: ["chat", "responses", "anthropic"],
  mcode: ["chat", "responses", "anthropic"],
  omp: ["chat", "responses", "anthropic", "gemini"],
  workbuddy: ["chat"],
  agy: [],
  copilot: [],
  codebuddy: [],
  zcode: [],
};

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

export const TOKEN_HUB_SYNC_APP_IDS = (
  Object.keys(TOKEN_HUB_APP_PROTOCOLS) as AppId[]
).filter((appId) => TOKEN_HUB_APP_PROTOCOLS[appId].length > 0);

export const TOKEN_HUB_KIMI_TYPE_BY_PROTOCOL = {
  chat: "openai",
  responses: "openai_responses",
  anthropic: "anthropic",
  gemini: "google-genai",
} satisfies Record<TokenHubProtocolName, string>;
