import { Clock3, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TOKEN_HUB_PROTOCOL_LABELS } from "@/lib/tokenhub/protocols";
import {
  clearTokenHubSyncLogs,
  type TokenHubSyncLogEntry,
} from "@/lib/tokenhub/syncLogs";
import type { TokenHubSyncAppDetail } from "@/lib/tokenhub/providers";
import type { TokenHubProtocolName } from "@/lib/tokenhub/types";

interface TokenHubSyncLogDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  logs: TokenHubSyncLogEntry[];
  onLogsChange: (logs: TokenHubSyncLogEntry[]) => void;
}

function protocolText(protocols: TokenHubSyncAppDetail["protocols"]): string {
  const values = Object.entries(protocols).filter(([, count]) => count > 0);

  return values
    .map(
      ([protocol, count]) =>
        TOKEN_HUB_PROTOCOL_LABELS[protocol as TokenHubProtocolName] +
        " " +
        count,
    )
    .join(", ");
}

function protocolListText(protocols: TokenHubProtocolName[]): string {
  return protocols
    .map((protocol) => TOKEN_HUB_PROTOCOL_LABELS[protocol] || protocol)
    .join(", ");
}

export function TokenHubSyncLogDialog({
  open,
  onOpenChange,
  logs,
  onLogsChange,
}: TokenHubSyncLogDialogProps) {
  const { t, i18n } = useTranslation();
  const dateFormatter = new Intl.DateTimeFormat(i18n.resolvedLanguage, {
    dateStyle: "short",
    timeStyle: "medium",
  });
  const clearLogs = () => {
    clearTokenHubSyncLogs();
    onLogsChange([]);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex h-[78vh] max-w-2xl flex-col p-0"
        zIndex="alert"
      >
        <DialogHeader className="border-b border-border-default px-6 py-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <DialogTitle className="flex items-center gap-2 text-xl">
                <Clock3 className="h-5 w-5 text-orange-500" />
                {t("tokenHub.syncLog")}
              </DialogTitle>
              <DialogDescription className="mt-2">
                {t("tokenHub.syncLogDescription")}
              </DialogDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={clearLogs}
              disabled={logs.length === 0}
              className="shrink-0 gap-2"
            >
              <Trash2 className="h-4 w-4" />
              {t("common.clear")}
            </Button>
          </div>
        </DialogHeader>

        <div className="min-h-0 flex-auto overflow-y-auto px-6 py-5">
          <div className="space-y-3">
            {logs.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border-default px-4 py-8 text-center text-sm text-muted-foreground">
                {t("tokenHub.noSyncLogs")}
              </div>
            ) : (
              logs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-lg border border-border-default bg-muted/15 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-medium">
                      {dateFormatter.format(log.createdAt)}
                    </div>
                    {log.status === "failed" ? (
                      <div className="rounded-md bg-red-500/10 px-2 py-1 text-xs font-medium text-red-500">
                        {t("tokenHub.syncFailed")}
                      </div>
                    ) : log.result ? (
                      <div className="text-xs text-muted-foreground">
                        {t("tokenHub.syncCounts", { ...log.result })}
                      </div>
                    ) : null}
                  </div>

                  {log.status === "failed" ? (
                    <div className="mt-3 rounded-md border border-red-500/20 bg-red-500/5 px-3 py-2 text-sm text-red-500">
                      {log.error?.unauthorized
                        ? t("tokenHub.sessionExpired")
                        : log.error?.message || t("tokenHub.syncFailed")}
                    </div>
                  ) : log.result ? (
                    <div className="mt-3 divide-y divide-border-default rounded-md border border-border-default bg-background/40">
                      {log.result.details.map((detail) => (
                        <div
                          key={detail.appId}
                          className="grid gap-2 px-3 py-2 text-sm sm:grid-cols-[120px_1fr]"
                        >
                          <div className="font-medium">{detail.appId}</div>
                          <div className="min-w-0 text-muted-foreground">
                            <div>{t("tokenHub.syncCounts", { ...detail })}</div>
                            <div className="mt-1 break-words text-xs">
                              {protocolText(detail.protocols) ||
                                t("tokenHub.noMatch")}
                            </div>
                            {detail.noMatchReason && (
                              <div className="mt-2 rounded-md bg-amber-500/10 px-2 py-1.5 text-xs text-amber-600 dark:text-amber-300">
                                <div>
                                  {t(detail.noMatchReason, {
                                    defaultValue: detail.noMatchReason,
                                  })}
                                </div>
                                <div className="mt-1">
                                  {t("tokenHub.appProtocols", {
                                    protocols:
                                      protocolListText(detail.appProtocols) ||
                                      t("tokenHub.none"),
                                  })}
                                </div>
                                <div>
                                  {t("tokenHub.serverProtocols", {
                                    protocols:
                                      protocolListText(
                                        detail.availableProtocols,
                                      ) || t("tokenHub.none"),
                                  })}
                                </div>
                                <div>
                                  {t("tokenHub.declaredProtocols", {
                                    protocols:
                                      protocolListText(
                                        detail.declaredProtocols,
                                      ) || t("tokenHub.none"),
                                  })}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </div>
        <DialogFooter className="px-6 py-4">
          <DialogClose asChild>
            <Button variant="outline">{t("common.close")}</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
