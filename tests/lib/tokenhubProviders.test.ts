import { afterEach, describe, expect, it, vi } from "vitest";
import { providersApi } from "@/lib/api/providers";
import { proxyApi } from "@/lib/api/proxy";
import type { Provider } from "@/types";
import { validateGrokBuildConfig } from "@/utils/grokBuildConfig";
import {
  buildTokenHubProviderId,
  buildTokenHubProvidersForApp,
  formatTokenHubSyncResult,
  syncTokenHubProvidersForApp,
  withTokenHubDefaultModel,
} from "@/lib/tokenhub/providers";
import { TOKEN_HUB_APP_PROTOCOLS } from "@/lib/tokenhub/protocols";
import type { TokenHubClientResourcesResponse } from "@/lib/tokenhub/types";

afterEach(() => vi.restoreAllMocks());

describe("TokenHub provider ids", () => {
  it("uses provider-key safe lowercase letters, numbers, and hyphens", () => {
    const id = buildTokenHubProviderId(
      "c3eda506-7e94-4e40-8e08-7df1f7b64e9c",
      "chat",
      "Subscription_ID",
    );

    expect(id).toBe("tokenhub-sub-subscription-id-chat");
    expect(id).toMatch(/^[a-z0-9-]+$/);
    expect(buildTokenHubProviderId("resource_id", "chat")).toBe(
      "tokenhub-resource-resource-id-chat",
    );
  });
});

describe("TokenHub provider protocol matching", () => {
  const resources: TokenHubClientResourcesResponse = {
    protocols: {
      anthropic: { base_url: "https://tokenhub.yufamily.cn" },
      chat: { base_url: "https://tokenhub.yufamily.cn/v1" },
      responses: { base_url: "https://tokenhub.yufamily.cn/v1" },
    },
    items: [
      {
        subscription_id: "subscription-1",
        resource_id: "c3eda506-7e94-4e40-8e08-7df1f7b64e9c",
        name: "minimax-m3",
        resource_name: "MiniMax",
        api_key: "th_test",
        models: [
          {
            name: "MiniMax-M2",
            display_name: "MiniMax-M2",
            protocols: ["chat", "responses"],
          },
          {
            name: "MiniMax-M3",
            display_name: "M3",
            protocols: ["chat", "anthropic"],
          },
        ],
      },
    ],
  };

  it("syncs OpenAI-compatible TokenHub models into Claude through local proxy formats", () => {
    const providers = buildTokenHubProvidersForApp(resources, "claude");

    expect(providers.map((provider) => provider.protocol)).toEqual([
      "chat",
      "responses",
      "anthropic",
    ]);
  });

  it("does not sync to Gemini unless the model exposes a Gemini protocol", () => {
    expect(buildTokenHubProvidersForApp(resources, "gemini")).toEqual([]);
  });

  it("publishes every Codex model in its protocol catalog independently of the default", async () => {
    const items = resources.items.map((item) => ({
      ...item,
      models: item.models.map((model) =>
        model.name === "MiniMax-M3"
          ? { ...model, protocols: ["responses" as const] }
          : model,
      ),
    }));
    vi.spyOn(providersApi, "getAll").mockResolvedValue({});
    vi.spyOn(providersApi, "updateTrayMenu").mockResolvedValue(true);
    const add = vi
      .spyOn(providersApi, "addWithoutSwitching")
      .mockResolvedValue(true);

    await syncTokenHubProvidersForApp({ ...resources, items }, "codex");
    const providers = add.mock.calls.map(([provider]) => provider);
    const responses = providers.find(
      ({ meta }) => meta?.tokenHubProtocol === "responses",
    )!;
    expect(responses.settingsConfig.config).toContain('wire_api = "responses"');
    expect(responses.settingsConfig.config).toContain('model = "MiniMax-M2"');
    expect(responses.settingsConfig.modelCatalog.models).toEqual([
      { model: "MiniMax-M2", displayName: "MiniMax-M2" },
      { model: "MiniMax-M3", displayName: "M3" },
    ]);
    const changed = withTokenHubDefaultModel(responses, "codex", "MiniMax-M3");
    expect(changed?.settingsConfig.config).toContain('model = "MiniMax-M3"');
    expect(changed?.settingsConfig.modelCatalog).toEqual(
      responses.settingsConfig.modelCatalog,
    );
    const chat = providers.find(
      ({ meta }) => meta?.tokenHubProtocol === "chat",
    )!;
    expect(chat.settingsConfig.modelCatalog.models).toHaveLength(1);
  });

  it("groups by subscription and protocol without crossing API keys or model permissions", () => {
    const [first] = resources.items;
    const data = {
      ...resources,
      items: [
        { ...first, models: [...first.models, first.models[0]] },
        { ...first, subscription_id: "subscription-2", api_key: "th_second" },
      ],
    };
    const groups = buildTokenHubProvidersForApp(data, "opencode");
    expect(groups).toHaveLength(6);
    expect(new Set(groups.map(({ id }) => id)).size).toBe(6);
    expect(groups.filter(({ protocol }) => protocol === "chat")).toMatchObject([
      {
        apiKey: "th_test",
        models: [{ id: "MiniMax-M2" }, { id: "MiniMax-M3", name: "M3" }],
      },
      {
        apiKey: "th_second",
        models: [{ id: "MiniMax-M2" }, { id: "MiniMax-M3", name: "M3" }],
      },
    ]);
    expect(groups[1].models.map(({ id }) => id)).toEqual(["MiniMax-M2"]);
    expect(groups[2].models.map(({ id }) => id)).toEqual(["MiniMax-M3"]);
  });

  it("uses the native client settings and only selects compatible protocols", async () => {
    vi.spyOn(providersApi, "getAll").mockResolvedValue({});
    vi.spyOn(providersApi, "getCurrent").mockResolvedValue("");
    vi.spyOn(providersApi, "updateTrayMenu").mockResolvedValue(true);
    const add = vi
      .spyOn(providersApi, "addWithoutSwitching")
      .mockResolvedValue(true);

    const grok = await syncTokenHubProvidersForApp(resources, "grokbuild");
    expect(grok.added).toBe(1);
    expect(grok.details[0].matchedProtocols).toEqual(["responses"]);
    expect(
      validateGrokBuildConfig(
        String(add.mock.calls[0][0].settingsConfig.config),
      ),
    ).toBeNull();

    add.mockClear();
    await syncTokenHubProvidersForApp(resources, "dsh");
    expect(add.mock.calls[0][0].settingsConfig).toMatchObject({
      api: "openai-completions",
      options: { baseURL: "https://tokenhub.yufamily.cn/v1" },
      models: { "MiniMax-M2": {} },
    });

    add.mockClear();
    await syncTokenHubProvidersForApp(resources, "kimi");
    expect(add.mock.calls[1][0].settingsConfig).toMatchObject({
      provider: { type: "openai_responses" },
    });
    const kimi = add.mock.calls[0][0];
    expect(Object.keys(kimi.settingsConfig.models)).toEqual([
      `${kimi.id}/MiniMax-M2`,
      `${kimi.id}/MiniMax-M3`,
    ]);

    add.mockClear();
    await syncTokenHubProvidersForApp(resources, "openclaw");
    expect(add.mock.calls[0][0].settingsConfig).toMatchObject({
      api: "openai-completions",
      models: [{ id: "MiniMax-M2" }, { id: "MiniMax-M3" }],
    });

    add.mockClear();
    await syncTokenHubProvidersForApp(resources, "opencode");
    expect(add.mock.calls[0][0].settingsConfig).toMatchObject({
      npm: "@ai-sdk/openai-compatible",
      models: { "MiniMax-M2": {}, "MiniMax-M3": { name: "M3" } },
    });
    expect(
      buildTokenHubProvidersForApp(resources, "workbuddy").map(
        ({ protocol }) => protocol,
      ),
    ).toEqual(["chat"]);
  });

  it("updates the same managed id and leaves a same-id manual row alone", async () => {
    const [chat, responses, anthropic] = buildTokenHubProvidersForApp(
      resources,
      "opencode",
    );
    const managed: Provider = {
      id: chat.id,
      name: "Managed",
      settingsConfig: {},
      createdAt: 1,
      meta: { source: "tokenhub" },
    };
    const manual: Provider = {
      id: responses.id,
      name: "Manual",
      settingsConfig: {},
    };
    vi.spyOn(providersApi, "getAll").mockResolvedValue({
      [managed.id]: managed,
      [manual.id]: manual,
      [anthropic.id]: { ...manual, id: anthropic.id },
    });
    vi.spyOn(providersApi, "getCurrent").mockResolvedValue("");
    vi.spyOn(providersApi, "getNativeDefaultProviderIds").mockResolvedValue([]);
    vi.spyOn(providersApi, "getOpenCodeLiveProviderIds").mockResolvedValue([]);
    vi.spyOn(providersApi, "updateTrayMenu").mockResolvedValue(true);
    const add = vi.spyOn(providersApi, "addWithoutSwitching");
    const update = vi.spyOn(providersApi, "update").mockResolvedValue(true);
    const remove = vi.spyOn(providersApi, "delete").mockResolvedValue(true);

    const result = await syncTokenHubProvidersForApp(resources, "opencode");
    expect(result).toMatchObject({
      added: 0,
      updated: 1,
      removed: 0,
      skipped: 2,
    });
    expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ id: managed.id, createdAt: 1 }),
      "opencode",
      managed.id,
    );
    expect(add).not.toHaveBeenCalled();

    await syncTokenHubProvidersForApp({ protocols: {}, items: [] }, "opencode");
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith(managed.id, "opencode");
  });

  it("keeps client protocol support in the centralized TokenHub matrix", () => {
    expect(TOKEN_HUB_APP_PROTOCOLS.opencode).toEqual([
      "responses",
      "chat",
      "anthropic",
      "gemini",
    ]);
    expect(TOKEN_HUB_APP_PROTOCOLS.openclaw).toContain("anthropic");
    expect(TOKEN_HUB_APP_PROTOCOLS.gemini).toEqual(["gemini"]);
  });

  it("includes the resource name in display names to disambiguate packages", () => {
    const [provider] = buildTokenHubProvidersForApp(resources, "opencode");

    expect(provider.name).toBe("TokenHub · minimax-m3 · OpenAI Compatible");
    expect(provider.resourceName).toBe("MiniMax");
  });

  function legacyChat(model: string, id: string): Provider {
    return {
      id,
      name: `Old ${model}`,
      settingsConfig: {},
      meta: {
        source: "tokenhub",
        resourceId: resources.items[0].resource_id,
        tokenHubProtocol: "chat",
        tokenHubModel: model,
      },
    };
  }

  const chatOnly = {
    ...resources,
    protocols: { chat: resources.protocols.chat },
  };

  it("migrates old cards into the current provider and refreshes its models in place", async () => {
    const oldM2 = legacyChat("MiniMax-M2", "tokenhub-old-chat-m2");
    const activeM3 = legacyChat("MiniMax-M3", "tokenhub-old-chat-m3");
    const rows = { [oldM2.id]: oldM2, [activeM3.id]: activeM3 };
    vi.spyOn(providersApi, "getAll").mockResolvedValue(rows);
    vi.spyOn(providersApi, "getCurrent").mockResolvedValue(activeM3.id);
    vi.spyOn(proxyApi, "getAppMode").mockResolvedValue({
      mode: "direct",
      attached: false,
      directProviderId: activeM3.id,
      routeProviderId: null,
    });
    vi.spyOn(proxyApi, "getProxyStack").mockResolvedValue({
      active: false,
      members: [],
    });
    vi.spyOn(providersApi, "updateTrayMenu").mockResolvedValue(true);
    const add = vi.spyOn(providersApi, "addWithoutSwitching");
    const update = vi
      .spyOn(providersApi, "update")
      .mockImplementation(async (provider) => {
        rows[provider.id] = provider;
        return true;
      });
    const remove = vi
      .spyOn(providersApi, "delete")
      .mockImplementation(async (id) => {
        delete rows[id];
        return true;
      });

    expect(await syncTokenHubProvidersForApp(chatOnly, "claude")).toMatchObject(
      {
        added: 0,
        updated: 1,
        removed: 1,
        skipped: 0,
        details: [{ protocols: { chat: 1 } }],
      },
    );
    expect(add).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalledWith(oldM2.id, "claude");
    expect(rows[activeM3.id]).toMatchObject({
      meta: {
        tokenHubSubscriptionId: "subscription-1",
        tokenHubModel: "MiniMax-M3",
        tokenHubModels: [{ id: "MiniMax-M2" }, { id: "MiniMax-M3" }],
      },
      settingsConfig: { env: { ANTHROPIC_MODEL: "MiniMax-M3" } },
    });
    const selected = withTokenHubDefaultModel(
      rows[activeM3.id],
      "claude",
      "MiniMax-M2",
    );
    expect(selected?.settingsConfig.env.ANTHROPIC_MODEL).toBe("MiniMax-M2");
    expect(selected?.settingsConfig.env.ANTHROPIC_AUTH_TOKEN).toBe("th_test");
    expect(
      withTokenHubDefaultModel(rows[activeM3.id], "claude", "unknown"),
    ).toBeNull();

    const fresh = {
      ...chatOnly,
      items: [
        {
          ...resources.items[0],
          name: "Renamed",
          api_key: "th_rotated",
          models: resources.items[0].models.slice(0, 1),
        },
      ],
    };
    expect(await syncTokenHubProvidersForApp(fresh, "claude")).toMatchObject({
      added: 0,
      updated: 1,
      removed: 0,
    });
    expect(update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        id: activeM3.id,
        name: "TokenHub · Renamed · OpenAI Compatible",
        settingsConfig: {
          env: expect.objectContaining({
            ANTHROPIC_MODEL: "MiniMax-M2",
            ANTHROPIC_AUTH_TOKEN: "th_rotated",
          }),
        },
      }),
      "claude",
      activeM3.id,
    );
  });

  it("preserves OpenCode default and small-model provider references during migration", async () => {
    const small = legacyChat("MiniMax-M2", "tokenhub-old-chat-m2");
    const primary = legacyChat("MiniMax-M3", "tokenhub-old-chat-m3");
    vi.spyOn(providersApi, "getAll").mockResolvedValue({
      [small.id]: small,
      [primary.id]: primary,
    });
    vi.spyOn(providersApi, "getCurrent").mockResolvedValue("");
    vi.spyOn(providersApi, "getNativeDefaultProviderIds").mockResolvedValue([
      primary.id,
      small.id,
    ]);
    vi.spyOn(providersApi, "getOpenCodeLiveProviderIds").mockResolvedValue([
      primary.id,
      small.id,
    ]);
    vi.spyOn(providersApi, "updateTrayMenu").mockResolvedValue(true);
    const update = vi.spyOn(providersApi, "update").mockResolvedValue(true);
    const remove = vi.spyOn(providersApi, "delete");

    expect(
      await syncTokenHubProvidersForApp(chatOnly, "opencode"),
    ).toMatchObject({
      added: 0,
      updated: 1,
      removed: 0,
      skipped: 1,
    });
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        settingsConfig: expect.objectContaining({
          models: {
            "MiniMax-M2": { name: "MiniMax-M2" },
            "MiniMax-M3": { name: "M3" },
          },
        }),
      }),
      "opencode",
      primary.id,
    );
    expect(remove).not.toHaveBeenCalled();
  });

  it("restores WorkBuddy's old live model owners if updating the merged card fails", async () => {
    const m2 = legacyChat("MiniMax-M2", "tokenhub-old-chat-m2");
    const m3 = legacyChat("MiniMax-M3", "tokenhub-old-chat-m3");
    vi.spyOn(providersApi, "getAll").mockResolvedValue({
      [m2.id]: m2,
      [m3.id]: m3,
    });
    vi.spyOn(providersApi, "getCurrent").mockResolvedValue("");
    vi.spyOn(providersApi, "getWorkBuddyModelOwners").mockResolvedValue([
      { id: "MiniMax-M2", owner: m2.id },
      { id: "MiniMax-M3", owner: m3.id },
    ]);
    vi.spyOn(providersApi, "update").mockRejectedValue(
      new Error("write failed"),
    );
    const detach = vi
      .spyOn(providersApi, "removeFromLiveConfig")
      .mockResolvedValue(true);
    const restore = vi
      .spyOn(providersApi, "switch")
      .mockResolvedValue({ warnings: [] });
    const remove = vi.spyOn(providersApi, "delete");

    await expect(
      syncTokenHubProvidersForApp(chatOnly, "workbuddy"),
    ).rejects.toThrow("write failed");
    expect(detach).toHaveBeenCalledWith(m3.id, "workbuddy");
    expect(restore).toHaveBeenCalledWith(m3.id, "workbuddy");
    expect(remove).not.toHaveBeenCalled();
  });

  it("formats sync details by app and protocol", () => {
    const summary = formatTokenHubSyncResult({
      added: 1,
      updated: 2,
      removed: 0,
      skipped: 0,
      details: [
        {
          appId: "opencode",
          added: 1,
          updated: 2,
          removed: 0,
          skipped: 0,
          generated: 3,
          protocols: { chat: 1, responses: 2 },
          appProtocols: ["responses", "chat", "anthropic", "gemini"],
          availableProtocols: ["chat", "responses"],
          declaredProtocols: ["chat", "responses"],
          matchedProtocols: ["chat", "responses"],
        },
      ],
    });

    expect(summary.title).toBe("TokenHub 同步完成：新增 1，更新 2，移除 0");
    expect(summary.description).toContain("opencode：新增 1 / 更新 2 / 移除 0");
    expect(summary.description).toContain("OpenAI Compatible 1");
  });
});
