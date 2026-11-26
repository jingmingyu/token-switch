import { chatCompletionsUrl } from "@/config/workbuddyProviderPresets";
import i18n from "@/i18n";
import type { AppId } from "@/lib/api";
import { providersApi } from "@/lib/api/providers";
import type { Provider } from "@/types";
import { buildGrokBuildConfig } from "@/utils/grokBuildConfig";
import type {
  TokenHubClientResourcesResponse,
  TokenHubGeneratedProvider,
  TokenHubProtocolName,
} from "./types";
import {
  TOKEN_HUB_APP_PROTOCOLS,
  TOKEN_HUB_HERMES_API_MODE_BY_PROTOCOL,
  TOKEN_HUB_KIMI_TYPE_BY_PROTOCOL,
  TOKEN_HUB_OPENCLAW_API_BY_PROTOCOL,
  TOKEN_HUB_OPENCODE_NPM_BY_PROTOCOL,
  TOKEN_HUB_PROTOCOL_LABELS,
  TOKEN_HUB_SYNC_APP_IDS,
} from "./protocols";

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

  return new Set(
    TOKEN_HUB_APP_PROTOCOLS[appId].filter((protocol) =>
      available.has(protocol),
    ),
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

  if (appId === "grokbuild") {
    return {
      config: buildGrokBuildConfig({
        model: provider.model,
        name: provider.displayName || provider.model,
        baseUrl: provider.baseURL,
        apiKey: provider.apiKey,
        apiBackend: "responses",
        contextWindow: 32_768,
      }),
    };
  }

  const model = {
    id: provider.model,
    name: provider.displayName || provider.model,
  };
  const modelApi = TOKEN_HUB_OPENCLAW_API_BY_PROTOCOL[provider.protocol];

  if (appId === "pi" || appId === "omp") {
    return {
      ...(appId === "pi" ? { name: provider.name } : {}),
      baseUrl: provider.baseURL,
      apiKey: provider.apiKey,
      api: modelApi,
      models: [model],
    };
  }

  if (appId === "mcode" || appId === "dsh") {
    return {
      name: provider.name,
      api: modelApi,
      options: { baseURL: provider.baseURL, apiKey: provider.apiKey },
      models: { [provider.model]: { name: model.name } },
    };
  }

  if (appId === "kimi") {
    return {
      provider: {
        type: TOKEN_HUB_KIMI_TYPE_BY_PROTOCOL[provider.protocol],
        base_url: provider.baseURL,
        api_key: provider.apiKey,
      },
      models: {
        [`${provider.id}/${provider.model}`]: {
          model: provider.model,
          display_name: model.name,
          max_context_size: 32_768,
        },
      },
    };
  }

  if (appId === "workbuddy") {
    return {
      vendor: provider.resourceName,
      url: chatCompletionsUrl(provider.baseURL),
      apiKey: provider.apiKey,
      models: [model],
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
    return {
      npm: TOKEN_HUB_OPENCODE_NPM_BY_PROTOCOL[provider.protocol],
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
    return {
      baseUrl: provider.baseURL,
      apiKey: provider.apiKey,
      api: TOKEN_HUB_OPENCLAW_API_BY_PROTOCOL[provider.protocol],
      models: [
        {
          id: provider.model,
          name: provider.displayName || provider.model,
        },
      ],
    };
  }

  if (appId === "hermes") {
    return {
      name: provider.name,
      base_url: provider.baseURL,
      api_key: provider.apiKey,
      api_mode: TOKEN_HUB_HERMES_API_MODE_BY_PROTOCOL[provider.protocol],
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
      isFullUrl: undefined,
      claudeDesktopMode:
        appId === "claude-desktop"
          ? "proxy"
          : existing?.meta?.claudeDesktopMode,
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
  details: TokenHubSyncAppDetail[];
}

export interface TokenHubSyncAppDetail {
  appId: AppId;
  added: number;
  updated: number;
  removed: number;
  skipped: number;
  generated: number;
  protocols: Partial<Record<TokenHubProtocolName, number>>;
  appProtocols: TokenHubProtocolName[];
  availableProtocols: TokenHubProtocolName[];
  declaredProtocols: TokenHubProtocolName[];
  matchedProtocols: TokenHubProtocolName[];
  noMatchReason?: string;
}

function availableProtocols(
  data: TokenHubClientResourcesResponse,
): TokenHubProtocolName[] {
  return Object.entries(data.protocols ?? [])
    .filter(([, config]) => config?.base_url || config?.url)
    .map(([protocol]) => protocol as TokenHubProtocolName);
}

function declaredProtocolsForApp(
  data: TokenHubClientResourcesResponse,
  appId: AppId,
): TokenHubProtocolName[] {
  const protocols = new Set<TokenHubProtocolName>();

  for (const item of data.items ?? []) {
    for (const model of item.models ?? []) {
      const declared =
        model.protocols && model.protocols.length > 0
          ? model.protocols
          : model.apps?.[appId];
      for (const protocol of declared ?? []) {
        protocols.add(protocol);
      }
    }
  }

  return Array.from(protocols);
}

function countProtocols(
  providers: TokenHubGeneratedProvider[],
): Partial<Record<TokenHubProtocolName, number>> {
  return providers.reduce<Partial<Record<TokenHubProtocolName, number>>>(
    (counts, provider) => {
      counts[provider.protocol] = (counts[provider.protocol] ?? 0) + 1;
      return counts;
    },
    {},
  );
}

function syncNoMatchReason(detail: {
  generated: number;
  appProtocols: TokenHubProtocolName[];
  availableProtocols: TokenHubProtocolName[];
  declaredProtocols: TokenHubProtocolName[];
  matchedProtocols: TokenHubProtocolName[];
}): string | undefined {
  if (detail.generated > 0 || detail.matchedProtocols.length > 0)
    return undefined;
  if (detail.declaredProtocols.length === 0) {
    return i18n.t("tokenHub.noDeclaredProtocols");
  }
  if (detail.availableProtocols.length === 0) {
    return i18n.t("tokenHub.noServerProtocols");
  }

  const appAvailable = detail.appProtocols.filter((protocol) =>
    detail.availableProtocols.includes(protocol),
  );
  if (appAvailable.length === 0) {
    return i18n.t("tokenHub.noAppProtocols");
  }

  return i18n.t("tokenHub.noModelProtocols");
}

async function releaseCurrentTokenHubProviderBeforeDelete(
  existingProviders: Record<string, Provider>,
  generatedIds: Set<string>,
  appId: AppId,
): Promise<string | null> {
  const currentId = await providersApi.getCurrent(appId).catch(() => "");
  if (!currentId) return null;

  const current = existingProviders[currentId];
  if (!current || current.meta?.source !== "tokenhub") return null;
  if (generatedIds.has(currentId)) return null;

  const fallback = Object.values(existingProviders).find(
    (provider) =>
      provider.id !== currentId && provider.meta?.source !== "tokenhub",
  );
  if (!fallback) return currentId;

  await providersApi.switch(fallback.id, appId);
  return null;
}

export async function syncTokenHubProvidersForApp(
  data: TokenHubClientResourcesResponse,
  appId: AppId,
): Promise<TokenHubSyncResult> {
  const existingProviders = await providersApi.getAll(appId);
  const generatedProviders = buildTokenHubProvidersForApp(data, appId);
  const generatedIds = new Set(
    generatedProviders.map((provider) => provider.id),
  );
  const protocolCounts = countProtocols(generatedProviders);
  const matchedProtocols = Object.keys(
    protocolCounts,
  ) as TokenHubProtocolName[];
  const detailBase = {
    appId,
    generated: generatedProviders.length,
    protocols: protocolCounts,
    appProtocols: Array.from(TOKEN_HUB_APP_PROTOCOLS[appId]),
    availableProtocols: availableProtocols(data),
    declaredProtocols: declaredProtocolsForApp(data, appId),
    matchedProtocols,
  };

  let added = 0;
  let updated = 0;
  let skipped = 0;

  for (const generated of generatedProviders) {
    const existing = existingProviders[generated.id];
    if (existing && existing.meta?.source !== "tokenhub") {
      skipped += 1;
      continue;
    }
    const provider = toProvider(generated, appId, existing);
    if (!provider) {
      skipped += 1;
      continue;
    }

    if (existing) {
      await providersApi.update(provider, appId, generated.id);
      updated += 1;
    } else {
      await providersApi.addWithoutSwitching(provider, appId);
      added += 1;
    }
  }

  let removed = 0;
  const blockedCurrentId = await releaseCurrentTokenHubProviderBeforeDelete(
    existingProviders,
    generatedIds,
    appId,
  );
  for (const existing of Object.values(existingProviders)) {
    if (existing.meta?.source !== "tokenhub") continue;
    if (generatedIds.has(existing.id)) continue;
    if (existing.id === blockedCurrentId) {
      skipped += 1;
      continue;
    }

    await providersApi.delete(existing.id, appId);
    removed += 1;
  }

  await providersApi.updateTrayMenu();

  return {
    added,
    updated,
    removed,
    skipped,
    details: [
      {
        added,
        updated,
        removed,
        skipped,
        ...detailBase,
        noMatchReason: syncNoMatchReason(detailBase),
      },
    ],
  };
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
    details: [],
  };

  for (const appId of appIds) {
    const result = await syncTokenHubProvidersForApp(data, appId);
    total.added += result.added;
    total.updated += result.updated;
    total.removed += result.removed;
    total.skipped += result.skipped;
    total.details.push(...result.details);
  }

  return total;
}

export function formatTokenHubSyncResult(result: TokenHubSyncResult): {
  title: string;
  description?: string;
} {
  const title =
    "TokenHub 同步完成：新增 " +
    result.added +
    "，更新 " +
    result.updated +
    "，移除 " +
    result.removed +
    (result.skipped > 0 ? "，跳过 " + result.skipped : "");

  const activeDetails = result.details.filter(
    (detail) =>
      detail.generated > 0 ||
      detail.added > 0 ||
      detail.updated > 0 ||
      detail.removed > 0 ||
      detail.skipped > 0,
  );

  const description = activeDetails
    .slice(0, 5)
    .map((detail) => {
      const protocolText = Object.entries(detail.protocols)
        .map(
          ([protocol, count]) =>
            TOKEN_HUB_PROTOCOL_LABELS[protocol as TokenHubProtocolName] +
            " " +
            count,
        )
        .join("、");

      return (
        detail.appId +
        "：新增 " +
        detail.added +
        " / 更新 " +
        detail.updated +
        " / 移除 " +
        detail.removed +
        (detail.skipped > 0 ? " / 跳过 " + detail.skipped : "") +
        (protocolText ? "（" + protocolText + "）" : "")
      );
    })
    .join("；");

  return {
    title,
    description:
      activeDetails.length > 5
        ? description + "；+" + (activeDetails.length - 5) + " 个客户端"
        : description || undefined,
  };
}
