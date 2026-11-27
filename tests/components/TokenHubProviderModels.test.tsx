import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TokenHubProviderModels } from "@/components/providers/TokenHubProviderModels";
import { providersApi } from "@/lib/api/providers";
import type { Provider } from "@/types";
import { createTestQueryClient } from "../utils/testQueryClient";

const provider: Provider = {
  id: "tokenhub-sub-test-anthropic",
  name: "TokenHub subscription",
  settingsConfig: { env: { ANTHROPIC_MODEL: "model-a" } },
  meta: {
    source: "tokenhub",
    tokenHubModel: "model-a",
    tokenHubModels: [
      { id: "model-a", name: "Model A" },
      { id: "model-b", name: "Model B" },
    ],
  },
};

afterEach(() => vi.restoreAllMocks());

describe("TokenHub provider models", () => {
  it("shows the models and changes the default without adding a new provider", async () => {
    vi.spyOn(providersApi, "getAll").mockResolvedValue({
      [provider.id]: provider,
    });
    const update = vi.spyOn(providersApi, "update").mockResolvedValue(true);
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <TokenHubProviderModels provider={provider} appId="claude" />
      </QueryClientProvider>,
    );
    const trigger = screen.getByRole("button", {
      name: "providerCard.chip.models",
    });
    expect(trigger).toHaveTextContent("2");
    await user.click(trigger);
    expect(screen.getByRole("button", { name: /Model A/ })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /Model B/ }));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith(
        expect.objectContaining({
          id: provider.id,
          settingsConfig: expect.objectContaining({
            env: expect.objectContaining({ ANTHROPIC_MODEL: "model-b" }),
          }),
        }),
        "claude",
        provider.id,
      ),
    );
  });

  it("lists native multi-model providers without overriding the client's default", async () => {
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <TokenHubProviderModels provider={provider} appId="opencode" />
      </QueryClientProvider>,
    );
    await user.click(
      screen.getByRole("button", { name: "providerCard.chip.models" }),
    );
    expect(screen.getByText("Model A")).toBeVisible();
    expect(screen.getByText("Model B")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: /Model B/ }),
    ).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByText("Model B")).not.toBeInTheDocument(),
    );
  });
});
