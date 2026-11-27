import { chatCompletionsUrl } from "@/config/workbuddyProviderPresets";
import { appHas } from "@/config/appSpecs";
import type { AppId } from "@/lib/api";
import { hermesApi } from "@/lib/api/hermes";
import { openclawApi } from "@/lib/api/openclaw";
import { piApi } from "@/lib/api/pi";
import { providersApi } from "@/lib/api/providers";
import { proxyApi } from "@/lib/api/proxy";
import type { Provider } from "@/types";
import { setCodexModelName } from "@/utils/codexConfigUtils";
import {
  buildGrokBuildConfig,
  parseGrokBuildConfig,
  updateGrokBuildConfig,
} from "@/utils/grokBuildConfig";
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
  subscriptionId?: string,
): string {
  return [
    "tokenhub",
    subscriptionId ? "sub" : "resource",
    subscriptionId || resourceId,
    protocol,
  ]
    .map(slug)
    .join("-");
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
    const groups = new Map<
      TokenHubProtocolName,
      Map<string, TokenHubGeneratedProvider["models"][number]>
    >();
    for (const model of item.models ?? []) {
      if (!model.name.trim()) continue;
      const protocols = modelProtocolsForApp(appId, model, supportedByApp);

      for (const protocol of protocols) {
        const models = groups.get(protocol) ?? new Map();
        if (!models.has(model.name)) {
          models.set(model.name, {
            id: model.name,
            name: model.display_name || model.name,
          });
        }
        groups.set(protocol, models);
      }
    }

    const resourceName = item.resource_name || item.name || item.resource_id;
    for (const [protocol, models] of groups) {
      const protocolConfig = data.protocols?.[protocol];
      const baseURL = protocolConfig?.base_url || protocolConfig?.url;
      if (!baseURL) continue;
      providers.push({
        id: buildTokenHubProviderId(
          item.resource_id,
          protocol,
          item.subscription_id,
        ),
        name: `TokenHub · ${item.name || resourceName} · ${TOKEN_HUB_PROTOCOL_LABELS[protocol]}`,
        apiKey: item.api_key,
        baseURL,
        models: Array.from(models.values()),
        protocol,
        source: "tokenhub",
        resourceId: item.resource_id,
        subscriptionId: item.subscription_id,
        resourceName,
      });
    }
  }

  return providers;
}

function codexToml(
  provider: TokenHubGeneratedProvider,
  modelId: string,
): string {
  const tomlString = (value: string) => JSON.stringify(value);
  const wireApi = provider.protocol === "chat" ? "chat" : "responses";

  return `model_provider = "custom"
model = ${tomlString(modelId)}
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
  defaultModel: TokenHubGeneratedProvider["models"][number],
): Record<string, unknown> | null {
  const models = provider.models;
  const modelApi = TOKEN_HUB_OPENCLAW_API_BY_PROTOCOL[provider.protocol];
  const modelMap = () =>
    Object.fromEntries(models.map(({ id, name }) => [id, { name }]));
  if (appId === "codex") {
    return {
      auth: { OPENAI_API_KEY: provider.apiKey },
      config: codexToml(provider, defaultModel.id),
      modelCatalog: {
        models: models.map(({ id, name }) => ({
          model: id,
          displayName: name,
        })),
      },
    };
  }

  if (appId === "grokbuild") {
    return {
      config: buildGrokBuildConfig({
        model: defaultModel.id,
        name: defaultModel.name,
        baseUrl: provider.baseURL,
        apiKey: provider.apiKey,
        apiBackend: "responses",
        contextWindow: 32_768,
      }),
    };
  }

  if (appId === "pi" || appId === "omp") {
    return {
      ...(appId === "pi" ? { name: provider.name } : {}),
      baseUrl: provider.baseURL,
      apiKey: provider.apiKey,
      api: modelApi,
      models,
    };
  }

  if (appId === "mcode" || appId === "dsh") {
    return {
      name: provider.name,
      api: modelApi,
      options: { baseURL: provider.baseURL, apiKey: provider.apiKey },
      models: modelMap(),
    };
  }

  if (appId === "kimi") {
    return {
      provider: {
        type: TOKEN_HUB_KIMI_TYPE_BY_PROTOCOL[provider.protocol],
        base_url: provider.baseURL,
        api_key: provider.apiKey,
      },
      models: Object.fromEntries(
        models.map(({ id, name }) => [
          `${provider.id}/${id}`,
          { model: id, display_name: name, max_context_size: 32_768 },
        ]),
      ),
    };
  }

  if (appId === "workbuddy") {
    return {
      vendor: provider.resourceName,
      url: chatCompletionsUrl(provider.baseURL),
      apiKey: provider.apiKey,
      models,
    };
  }

  if (appId === "claude" || appId === "claude-desktop") {
    return {
      env: {
        ANTHROPIC_BASE_URL: provider.baseURL,
        ANTHROPIC_AUTH_TOKEN: provider.apiKey,
        ...claudeModelEnv(defaultModel.id),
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
      models: modelMap(),
    };
  }

  if (appId === "openclaw") {
    return {
      baseUrl: provider.baseURL,
      apiKey: provider.apiKey,
      api: modelApi,
      models,
    };
  }

  if (appId === "hermes") {
    return {
      name: provider.name,
      base_url: provider.baseURL,
      api_key: provider.apiKey,
      api_mode: TOKEN_HUB_HERMES_API_MODE_BY_PROTOCOL[provider.protocol],
      // Hermes uses the first model when switching to a provider.
      models: [
        defaultModel,
        ...models.filter(({ id }) => id !== defaultModel.id),
      ],
    };
  }

  if (appId === "gemini") {
    if (provider.protocol !== "gemini") return null;

    return {
      env: {
        GOOGLE_GEMINI_BASE_URL: provider.baseURL,
        GEMINI_API_KEY: provider.apiKey,
        GEMINI_MODEL: defaultModel.id,
      },
      config: {},
    };
  }

  return null;
}

function claudeModelEnv(id: string) {
  return {
    ANTHROPIC_MODEL: id,
    ANTHROPIC_DEFAULT_HAIKU_MODEL: id,
    ANTHROPIC_DEFAULT_SONNET_MODEL: id,
    ANTHROPIC_DEFAULT_OPUS_MODEL: id,
  };
}

function desktopRoutes(model: TokenHubGeneratedProvider["models"][number]) {
  return {
    "claude-sonnet-4-6": { model: model.id, labelOverride: model.name },
  };
}

export function canChooseTokenHubDefaultModel(appId: AppId): boolean {
  return (
    appId === "codex" ||
    appId === "grokbuild" ||
    appId === "claude" ||
    appId === "claude-desktop" ||
    appId === "gemini"
  );
}

export function withTokenHubDefaultModel(
  provider: Provider,
  appId: AppId,
  modelId: string,
): Provider | null {
  const meta = provider.meta;
  if (meta?.source !== "tokenhub" || !canChooseTokenHubDefaultModel(appId))
    return null;
  const model = meta.tokenHubModels?.find(({ id }) => id === modelId);
  if (!model || meta.tokenHubModel === modelId) return null;

  const settingsConfig = { ...provider.settingsConfig };
  const nextMeta = { ...meta, tokenHubModel: modelId };
  if (appId === "codex") {
    settingsConfig.config = setCodexModelName(
      settingsConfig.config ?? "",
      modelId,
    );
  } else if (appId === "grokbuild") {
    const config = parseGrokBuildConfig(settingsConfig.config, provider.name);
    settingsConfig.config = updateGrokBuildConfig(settingsConfig.config, {
      ...config,
      model: modelId,
      upstreamModel: modelId,
      name: model.name,
    });
  } else {
    settingsConfig.env = {
      ...settingsConfig.env,
      ...(appId === "gemini"
        ? { GEMINI_MODEL: modelId }
        : claudeModelEnv(modelId)),
    };
    if (appId === "claude-desktop")
      nextMeta.claudeDesktopModelRoutes = desktopRoutes(model);
  }
  return { ...provider, settingsConfig, meta: nextMeta };
}

const providerWrites = new Map<AppId, Promise<void>>();

function queueProviderWrite<T>(
  appId: AppId,
  write: () => Promise<T>,
): Promise<T> {
  const result = (providerWrites.get(appId) ?? Promise.resolve()).then(write);
  const settled = result.then(
    () => undefined,
    () => undefined,
  );
  providerWrites.set(appId, settled);
  void settled.then(() => {
    if (providerWrites.get(appId) === settled) providerWrites.delete(appId);
  });
  return result;
}

export function setTokenHubDefaultModel(
  appId: AppId,
  providerId: string,
  modelId: string,
): Promise<void> {
  return queueProviderWrite(appId, async () => {
    const provider = (await providersApi.getAll(appId))[providerId];
    const updated =
      provider && withTokenHubDefaultModel(provider, appId, modelId);
    if (updated) await providersApi.update(updated, appId, providerId);
  });
}

function toProvider(
  generated: TokenHubGeneratedProvider,
  appId: AppId,
  existing?: Provider,
): Provider | null {
  const defaultModel =
    generated.models.find(({ id }) => id === existing?.meta?.tokenHubModel) ??
    generated.models[0];
  const settingsConfig = buildSettingsConfig(generated, appId, defaultModel);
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
      tokenHubSubscriptionId: generated.subscriptionId,
      tokenHubProtocol: generated.protocol,
      tokenHubModel: defaultModel.id,
      tokenHubModels: generated.models,
      tokenHubResourceName: generated.resourceName,
      tokenHubSyncedAt: Date.now(),
      apiFormat,
      apiKeyField:
        appId === "claude" || appId === "claude-desktop"
          ? "ANTHROPIC_AUTH_TOKEN"
          : existing?.meta?.apiKeyField,
      isFullUrl: undefined,
      stackModels:
        appId === "claude"
          ? generated.models.map(({ id, name }) => ({
              model: id,
              displayName: name,
            }))
          : existing?.meta?.stackModels,
      claudeDesktopMode:
        appId === "claude-desktop"
          ? "proxy"
          : existing?.meta?.claudeDesktopMode,
      claudeDesktopModelRoutes:
        appId === "claude-desktop"
          ? desktopRoutes(defaultModel)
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
    return "tokenHub.noDeclaredProtocols";
  }
  if (detail.availableProtocols.length === 0) {
    return "tokenHub.noServerProtocols";
  }

  const appAvailable = detail.appProtocols.filter((protocol) =>
    detail.availableProtocols.includes(protocol),
  );
  if (appAvailable.length === 0) {
    return "tokenHub.noAppProtocols";
  }

  return "tokenHub.noModelProtocols";
}

async function getProviderReferences(appId: AppId, currentId: string) {
  let preferredId = currentId;
  const pinned = new Set<string>();
  const live = new Set<string>();
  if (appHas(appId, "routeMode")) {
    const mode = await proxyApi.getAppMode(appId);
    if (mode.routeProviderId) pinned.add(mode.routeProviderId);
    if (mode.directProviderId) pinned.add(mode.directProviderId);
    if (appHas(appId, "stack")) {
      const stack = await proxyApi.getProxyStack(appId);
      for (const member of stack.members) pinned.add(member.providerId);
    }
  }
  if (appId === "opencode" || appId === "mcode") {
    const [defaults, ids] = await Promise.all([
      providersApi.getNativeDefaultProviderIds(appId),
      appId === "opencode" ? providersApi.getOpenCodeLiveProviderIds() : [],
    ]);
    preferredId = defaults[0] || currentId;
    for (const id of defaults) pinned.add(id);
    for (const id of ids) live.add(id);
  } else if (appId === "openclaw") {
    const [model, ids] = await Promise.all([
      openclawApi.getDefaultModel(),
      providersApi.getOpenClawLiveProviderIds(),
    ]);
    preferredId = model?.primary.split("/")[0] || currentId;
    for (const fallback of model?.fallbacks ?? [])
      pinned.add(fallback.split("/")[0]);
    for (const id of ids) live.add(id);
  } else if (appId === "hermes") {
    const [model, ids] = await Promise.all([
      hermesApi.getModelConfig(),
      providersApi.getHermesLiveProviderIds(),
    ]);
    preferredId = model?.provider || currentId;
    for (const id of ids) live.add(id);
  } else if (appId === "pi" || appId === "omp") {
    const state = await piApi.getCurrentState(appId);
    preferredId = state.defaultProviderId || currentId;
    for (const id of state.enabledProviderIds) live.add(id);
  } else if (appId === "workbuddy") {
    for (const { owner } of await providersApi.getWorkBuddyModelOwners()) {
      if (owner) live.add(owner);
    }
  }
  if (preferredId) pinned.add(preferredId);
  return { preferredId, pinned, live };
}

function groupCandidates(
  group: TokenHubGeneratedProvider,
  managed: Provider[],
  groups: TokenHubGeneratedProvider[],
): Provider[] {
  const legacyGroupIsUnambiguous = !groups.some(
    (other) =>
      other !== group &&
      other.resourceId === group.resourceId &&
      other.protocol === group.protocol,
  );
  return managed.filter(({ id, meta }) => {
    if (meta?.tokenHubProtocol && meta.tokenHubProtocol !== group.protocol)
      return false;
    if (meta?.tokenHubSubscriptionId) {
      return (
        meta.tokenHubSubscriptionId === group.subscriptionId &&
        meta.tokenHubProtocol === group.protocol
      );
    }
    if (id === group.id) return true;
    return (
      legacyGroupIsUnambiguous &&
      meta?.resourceId === group.resourceId &&
      meta.tokenHubProtocol === group.protocol
    );
  });
}

async function updateGroupedProvider(
  provider: Provider,
  appId: AppId,
  detach: Provider[],
) {
  const detached: Provider[] = [];
  try {
    // WorkBuddy's model IDs are global. Release ownership without deleting
    // the old cards before writing the survivor's combined model list.
    for (const sibling of detach) {
      await providersApi.removeFromLiveConfig(sibling.id, appId);
      detached.push(sibling);
    }
    await providersApi.update(provider, appId, provider.id);
  } catch (error) {
    let rollbackFailed = false;
    for (const sibling of detached) {
      try {
        await providersApi.switch(sibling.id, appId);
      } catch {
        rollbackFailed = true;
      }
    }
    if (rollbackFailed) {
      throw new Error(`WorkBuddy provider rollback failed: ${String(error)}`);
    }
    throw error;
  }
}

export function syncTokenHubProvidersForApp(
  data: TokenHubClientResourcesResponse,
  appId: AppId,
): Promise<TokenHubSyncResult> {
  return queueProviderWrite(appId, () => syncProviders(data, appId));
}

async function syncProviders(
  data: TokenHubClientResourcesResponse,
  appId: AppId,
): Promise<TokenHubSyncResult> {
  const existingProviders = await providersApi.getAll(appId);
  const generatedProviders = buildTokenHubProvidersForApp(data, appId);
  const managed = Object.values(existingProviders).filter(
    (provider) => provider.meta?.source === "tokenhub",
  );
  const plans = generatedProviders.map((group) => ({
    group,
    candidates: groupCandidates(group, managed, generatedProviders),
  }));
  const matching = new Set(
    plans.flatMap(({ candidates }) => candidates.map(({ id }) => id)),
  );
  const mayRemove =
    matching.size < managed.length ||
    plans.some(({ candidates }) => candidates.length > 1);
  const currentId = mayRemove ? await providersApi.getCurrent(appId) : "";
  const refs = mayRemove
    ? await getProviderReferences(appId, currentId)
    : {
        preferredId: "",
        pinned: new Set<string>(),
        live: new Set<string>(),
      };
  const retained = new Set<string>();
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

  for (const { group: generated, candidates } of plans) {
    const priority = (provider: Provider) =>
      (provider.id === refs.preferredId ? 16 : 0) +
      (refs.pinned.has(provider.id) ? 8 : 0) +
      (refs.live.has(provider.id) || provider.meta?.liveConfigManaged ? 4 : 0) +
      (provider.meta?.tokenHubModels?.length || provider.id === generated.id
        ? 2
        : 0);
    const [existing] = candidates.sort(
      (a, b) =>
        priority(b) - priority(a) ||
        (a.createdAt ?? 0) - (b.createdAt ?? 0) ||
        a.id.localeCompare(b.id),
    );
    const id = existing?.id ?? generated.id;
    if (retained.has(id) || (!existing && existingProviders[id])) {
      for (const candidate of candidates) retained.add(candidate.id);
      skipped += 1;
      continue;
    }
    const provider = toProvider({ ...generated, id }, appId, existing);
    if (!provider) {
      for (const candidate of candidates) retained.add(candidate.id);
      skipped += 1;
      continue;
    }

    if (existing) {
      const detach =
        appId === "workbuddy"
          ? candidates.filter(
              (sibling) =>
                sibling.id !== id &&
                refs.live.has(sibling.id) &&
                !sibling.inFailoverQueue,
            )
          : [];
      await updateGroupedProvider(provider, appId, detach);
      updated += 1;
    } else {
      await providersApi.addWithoutSwitching(provider, appId);
      added += 1;
    }
    retained.add(id);
  }

  let removed = 0;
  const hasStaleCurrent = managed.some(
    ({ id }) => id === currentId && !matching.has(id),
  );
  if (hasStaleCurrent && !retained.has(currentId)) {
    const fallback = Object.values(existingProviders).find(
      (provider) => provider.meta?.source !== "tokenhub",
    );
    if (fallback) {
      await providersApi.switch(fallback.id, appId);
      const next = await providersApi.getCurrent(appId);
      const freshRefs = await getProviderReferences(appId, next);
      refs.pinned.clear();
      for (const id of freshRefs.pinned) refs.pinned.add(id);
    }
  }
  for (const existing of managed) {
    if (retained.has(existing.id)) continue;
    if (
      refs.pinned.has(existing.id) ||
      (matching.has(existing.id) && existing.inFailoverQueue)
    ) {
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
