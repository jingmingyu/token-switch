import type { AppId } from "@/lib/api";
import { providersApi } from "@/lib/api/providers";
import type { Provider } from "@/types";
import type {
  TokenHubClientResourcesResponse,
  TokenHubGeneratedProvider,
  TokenHubProtocolName,
} from "./types";

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function buildTokenHubProviderId(
  resourceId: string,
  protocol: TokenHubProtocolName,
  modelName: string,
): string {
  return ["tokenhub", resourceId, protocol, modelName].map(slug).join("-");
}

function supportedTokenHubProtocolsForApp(
  appId: AppId,
  data: TokenHubClientResourcesResponse,
): Set<TokenHubProtocolName> {
  const available = new Set(
    Object.entries(data.protocols ?? [])
      .filter(([, config]) => config?.base_url || config?.url)
      .map(([protocol]) => protocol as TokenHubProtocolName),
  );

  const supportedByApp: Partial<Record<AppId, TokenHubProtocolName[]>> = {
    codex: ["chat", "responses"],
    claude: ["anthropic", "chat", "responses", "gemini"],
    "claude-desktop": ["anthropic", "chat", "responses", "gemini"],
    gemini: ["gemini"],
    opencode: ["chat", "responses", "anthropic", "gemini"],
    openclaw: ["chat", "responses", "anthropic", "gemini"],
    hermes: ["chat", "responses", "anthropic"],
  };

  return new Set(
    (supportedByApp[appId] ?? []).filter((protocol) => available.has(protocol)),
  );
}

function modelProtocolsForApp(
  appId: AppId,
  model: TokenHubClientResourcesResponse["items"][number]["models"][number],
  supportedByApp: Set<TokenHubProtocolName>,
): TokenHubProtocolName[] {
  const declaredProtocols =
    model.protocols && model.protocols.length > 0
      ? model.protocols
      : model.apps?.[appId];

  return (declaredProtocols ?? []).filter((protocol) =>
    supportedByApp.has(protocol),
  );
}

export function buildTokenHubProvidersForApp(
  data: TokenHubClientResourcesResponse,
  appId: AppId,
): TokenHubGeneratedProvider[] {
  const providers: TokenHubGeneratedProvider[] = [];
  const supportedByApp = supportedTokenHubProtocolsForApp(appId, data);

  for (const item of data.items ?? []) {
    for (const model of item.models ?? []) {
      const protocols = modelProtocolsForApp(appId, model, supportedByApp);

      for (const protocol of protocols) {
        const protocolConfig = data.protocols?.[protocol];
        const baseURL = protocolConfig?.base_url || protocolConfig?.url;
        if (!baseURL) continue;

        providers.push({
          id: buildTokenHubProviderId(item.resource_id, protocol, model.name),
          name: `TokenHub · ${item.name} · ${model.display_name || model.name} · ${protocol}`,
          apiKey: item.api_key,
          baseURL,
          model: model.name,
          displayName: model.display_name,
          protocol,
          source: "tokenhub",
          resourceId: item.resource_id,
          resourceName: item.name,
        });
      }
    }
  }

  return providers;
}

function codexToml(provider: TokenHubGeneratedProvider): string {
  const tomlString = (value: string) => JSON.stringify(value);
  const wireApi = provider.protocol === "chat" ? "chat" : "responses";

  return `model_provider = "custom"
model = ${tomlString(provider.model)}
model_reasoning_effort = "high"
disable_response_storage = true

[model_providers.custom]
name = ${tomlString(provider.name)}
base_url = ${tomlString(provider.baseURL)}
wire_api = ${tomlString(wireApi)}
requires_openai_auth = true`;
}

function buildSettingsConfig(
  provider: TokenHubGeneratedProvider,
  appId: AppId,
): Record<string, unknown> | null {
  if (appId === "codex") {
    return {
      auth: { OPENAI_API_KEY: provider.apiKey },
      config: codexToml(provider),
    };
  }

  if (appId === "claude" || appId === "claude-desktop") {
    return {
      env: {
        ANTHROPIC_BASE_URL: provider.baseURL,
        ANTHROPIC_AUTH_TOKEN: provider.apiKey,
        ANTHROPIC_MODEL: provider.model,
        ANTHROPIC_DEFAULT_HAIKU_MODEL: provider.model,
        ANTHROPIC_DEFAULT_SONNET_MODEL: provider.model,
        ANTHROPIC_DEFAULT_OPUS_MODEL: provider.model,
      },
    };
  }

  if (appId === "opencode") {
    const npmPackage =
      provider.protocol === "responses"
        ? "@ai-sdk/openai"
        : provider.protocol === "anthropic"
          ? "@ai-sdk/anthropic"
          : provider.protocol === "gemini"
            ? "@ai-sdk/google"
            : "@ai-sdk/openai-compatible";

    return {
      npm: npmPackage,
      name: provider.name,
      options: {
        baseURL: provider.baseURL,
        apiKey: provider.apiKey,
        setCacheKey: true,
      },
      models: {
        [provider.model]: {
          name: provider.displayName || provider.model,
        },
      },
    };
  }

  if (appId === "openclaw") {
    const api =
      provider.protocol === "responses"
        ? "openai-responses"
        : provider.protocol === "gemini"
          ? "google-generative-ai"
        : provider.protocol === "anthropic"
          ? "anthropic-messages"
          : "openai-completions";

    return {
      baseUrl: provider.baseURL,
      apiKey: provider.apiKey,
      api,
      models: [
        {
          id: provider.model,
          name: provider.displayName || provider.model,
        },
      ],
    };
  }

  if (appId === "hermes") {
    const apiMode =
      provider.protocol === "responses"
        ? "codex_responses"
        : provider.protocol === "anthropic"
          ? "anthropic_messages"
          : "chat_completions";

    return {
      name: provider.name,
      base_url: provider.baseURL,
      api_key: provider.apiKey,
      api_mode: apiMode,
      models: [
        {
          id: provider.model,
          name: provider.displayName || provider.model,
        },
      ],
    };
  }

  if (appId === "gemini") {
    if (provider.protocol !== "gemini") return null;

    return {
      env: {
        GOOGLE_GEMINI_BASE_URL: provider.baseURL,
        GEMINI_API_KEY: provider.apiKey,
        GEMINI_MODEL: provider.model,
      },
      config: {},
    };
  }

  return null;
}

function toProvider(
  generated: TokenHubGeneratedProvider,
  appId: AppId,
  existing?: Provider,
): Provider | null {
  const settingsConfig = buildSettingsConfig(generated, appId);
  if (!settingsConfig) return null;

  const apiFormat =
    generated.protocol === "anthropic"
      ? "anthropic"
      : generated.protocol === "gemini"
        ? "gemini_native"
      : generated.protocol === "responses"
        ? "openai_responses"
        : "openai_chat";

  return {
    ...existing,
    id: generated.id,
    name: generated.name,
    websiteUrl: "https://tokenhub.yufamily.cn",
    category: "aggregator",
    createdAt: existing?.createdAt ?? Date.now(),
    settingsConfig,
    icon: "key",
    iconColor: "#f97316",
    meta: {
      ...(existing?.meta ?? {}),
      source: "tokenhub",
      resourceId: generated.resourceId,
      tokenHubProtocol: generated.protocol,
      tokenHubModel: generated.model,
      tokenHubResourceName: generated.resourceName,
      tokenHubSyncedAt: Date.now(),
      apiFormat,
      apiKeyField:
        appId === "claude" || appId === "claude-desktop"
          ? "ANTHROPIC_AUTH_TOKEN"
          : existing?.meta?.apiKeyField,
      isFullUrl: true,
      claudeDesktopMode:
        appId === "claude-desktop" ? "proxy" : existing?.meta?.claudeDesktopMode,
      claudeDesktopModelRoutes:
        appId === "claude-desktop"
          ? {
              "claude-sonnet-4-6": {
                model: generated.model,
                labelOverride: generated.displayName || generated.model,
              },
            }
          : existing?.meta?.claudeDesktopModelRoutes,
    },
  };
}

export interface TokenHubSyncResult {
  added: number;
  updated: number;
  removed: number;
  skipped: number;
}

export const TOKEN_HUB_SYNC_APP_IDS: AppId[] = [
  "codex",
  "claude",
  "claude-desktop",
  "opencode",
  "openclaw",
  "hermes",
];

export async function syncTokenHubProvidersForApp(
  data: TokenHubClientResourcesResponse,
  appId: AppId,
): Promise<TokenHubSyncResult> {
  const existingProviders = await providersApi.getAll(appId);
  const generatedProviders = buildTokenHubProvidersForApp(data, appId);
  const generatedIds = new Set(generatedProviders.map((provider) => provider.id));

  let added = 0;
  let updated = 0;
  let skipped = 0;

  for (const generated of generatedProviders) {
    const existing = existingProviders[generated.id];
    const provider = toProvider(generated, appId, existing);
    if (!provider) {
      skipped += 1;
      continue;
    }

    if (existing) {
      await providersApi.update(provider, appId, generated.id);
      updated += 1;
    } else {
      await providersApi.add(provider, appId, false);
      added += 1;
    }
  }

  let removed = 0;
  for (const existing of Object.values(existingProviders)) {
    if (existing.meta?.source !== "tokenhub") continue;
    if (generatedIds.has(existing.id)) continue;

    await providersApi.delete(existing.id, appId);
    removed += 1;
  }

  await providersApi.updateTrayMenu();

  return { added, updated, removed, skipped };
}

export async function syncTokenHubProvidersForApps(
  data: TokenHubClientResourcesResponse,
  appIds: AppId[] = TOKEN_HUB_SYNC_APP_IDS,
): Promise<TokenHubSyncResult> {
  const total: TokenHubSyncResult = {
    added: 0,
    updated: 0,
    removed: 0,
    skipped: 0,
  };

  for (const appId of appIds) {
    const result = await syncTokenHubProvidersForApp(data, appId);
    total.added += result.added;
    total.updated += result.updated;
    total.removed += result.removed;
    total.skipped += result.skipped;
  }

  return total;
}
