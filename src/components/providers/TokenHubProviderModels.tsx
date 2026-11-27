import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, List } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { AppId } from "@/lib/api";
import { providersQueryOptions } from "@/lib/query/queries";
import {
  canChooseTokenHubDefaultModel,
  setTokenHubDefaultModel,
} from "@/lib/tokenhub/providers";
import type { Provider } from "@/types";
import { extractErrorMessage } from "@/utils/errorUtils";

export function TokenHubProviderModels({
  provider,
  appId,
}: {
  provider: Provider;
  appId: AppId;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const chooseDefault = useMutation({
    mutationFn: (modelId: string) =>
      setTokenHubDefaultModel(appId, provider.id, modelId),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: providersQueryOptions(appId).queryKey,
      }),
    onError: (error) =>
      toast.error(
        t("notifications.updateFailed", {
          error: extractErrorMessage(error) || t("common.unknown"),
        }),
      ),
  });
  const models = provider.meta?.tokenHubModels ?? [];
  if (!models.length) return null;
  const label = t("providerCard.chip.models", { count: models.length });
  const selectable = canChooseTokenHubDefaultModel(appId);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="compact"
          className="shrink-0 gap-1 px-1.5 tabular-nums"
          aria-label={label}
          title={label}
        >
          <List className="size-3.5" aria-hidden="true" />
          <span aria-hidden="true">{models.length}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-72 max-w-[var(--radix-popover-content-available-width)] overflow-hidden"
        aria-label={label}
      >
        <div className="border-b border-border px-3 py-2 text-body font-semibold">
          {label}
        </div>
        <ul className="max-h-[min(16rem,calc(var(--radix-popover-content-available-height)-3rem))] overflow-y-auto overscroll-contain p-1">
          {models.map(({ id, name }) => {
            const isDefault = selectable && id === provider.meta?.tokenHubModel;
            const text = (
              <span className="min-w-0 flex-1 break-all">
                <span className="block text-body text-fg-1">{name}</span>
                {name !== id && (
                  <span className="block text-xs text-fg-2">{id}</span>
                )}
              </span>
            );
            return (
              <li key={id}>
                {selectable ? (
                  <button
                    type="button"
                    disabled={isDefault || chooseDefault.isPending}
                    title={
                      isDefault
                        ? t("providerCard.chip.default")
                        : t("providerCard.action.setDefault")
                    }
                    className="flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left enabled:hover:bg-subtle focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring"
                    onClick={() => chooseDefault.mutate(id)}
                  >
                    {text}
                    {isDefault && (
                      <Check
                        className="size-3.5 shrink-0 text-action-text"
                        aria-label={t("providerCard.chip.default")}
                      />
                    )}
                  </button>
                ) : (
                  <div className="px-2 py-1.5">{text}</div>
                )}
              </li>
            );
          })}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
