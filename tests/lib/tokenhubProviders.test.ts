import { afterEach, describe, expect, it, vi } from "vitest";
import { providersApi } from "@/lib/api/providers";
import type { Provider } from "@/types";
import { validateGrokBuildConfig } from "@/utils/grokBuildConfig";
import {
  buildTokenHubProviderId,
  buildTokenHubProvidersForApp,
  formatTokenHubSyncResult,
  syncTokenHubProvidersForApp,
} from "@/lib/tokenhub/providers";
import { TOKEN_HUB_APP_PROTOCOLS } from "@/lib/tokenhub/protocols";
import type { TokenHubClientResourcesResponse } from "@/lib/tokenhub/types";

afterEach(() => vi.restoreAllMocks());

describe("TokenHub provider ids", () => {
  it("uses provider-key safe lowercase letters, numbers, and hyphens", () => {
    const id = buildTokenHubProviderId(
      "c3eda506-7e94-4e40-8e08-7df1f7b64e9c",
      "chat",
      "minimax-m2.7",
    );

    expect(id).toBe(
      "tokenhub-c3eda506-7e94-4e40-8e08-7df1f7b64e9c-chat-minimax-m2-7",
    );
    expect(id).toMatch(/^[a-z0-9-]+$/);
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
        resource_id: "c3eda506-7e94-4e40-8e08-7df1f7b64e9c",
        name: "minimax-m3",
        api_key: "th_test",
        models: [
          {
            name: "MiniMax-M2",
            display_name: "MiniMax-M2",
            protocols: ["chat", "responses"],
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
    ]);
  });

  it("does not sync to Gemini unless the model exposes a Gemini protocol", () => {
    expect(buildTokenHubProvidersForApp(resources, "gemini")).toEqual([]);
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
    expect(
      buildTokenHubProvidersForApp(resources, "workbuddy").map(
        ({ protocol }) => protocol,
      ),
    ).toEqual(["chat"]);
  });

  it("updates the same managed id and leaves a same-id manual row alone", async () => {
    const [chat, responses] = buildTokenHubProvidersForApp(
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
    });
    vi.spyOn(providersApi, "getCurrent").mockResolvedValue("");
    vi.spyOn(providersApi, "updateTrayMenu").mockResolvedValue(true);
    const add = vi.spyOn(providersApi, "addWithoutSwitching");
    const update = vi.spyOn(providersApi, "update").mockResolvedValue(true);
    const remove = vi.spyOn(providersApi, "delete").mockResolvedValue(true);

    const result = await syncTokenHubProvidersForApp(resources, "opencode");
    expect(result).toMatchObject({
      added: 0,
      updated: 1,
      removed: 0,
      skipped: 1,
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

    expect(provider.name).toBe("TokenHub · minimax-m3 · MiniMax-M2 · chat");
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
