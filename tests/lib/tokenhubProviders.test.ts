import { describe, expect, it } from "vitest";
import {
  buildTokenHubProviderId,
  buildTokenHubProvidersForApp,
} from "@/lib/tokenhub/providers";
import type { TokenHubClientResourcesResponse } from "@/lib/tokenhub/types";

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

  it("includes the resource name in display names to disambiguate packages", () => {
    const [provider] = buildTokenHubProvidersForApp(resources, "opencode");

    expect(provider.name).toBe("TokenHub · minimax-m3 · MiniMax-M2 · chat");
  });
});
