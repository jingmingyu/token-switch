import { Bell, CheckCircle2, Info, Trash2, TriangleAlert } from "lucide-react";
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
import { cn } from "@/lib/utils";
import {
  clearTokenHubNotificationHistory,
  type TokenHubNotificationHistoryEntry,
} from "@/lib/tokenhub/notifications";

interface TokenHubNotificationHistoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  history: TokenHubNotificationHistoryEntry[];
  onHistoryChange: (history: TokenHubNotificationHistoryEntry[]) => void;
}

function severityMeta(severity: TokenHubNotificationHistoryEntry["severity"]) {
  if (severity === "success") {
    return {
      label: "tokenHub.severitySuccess",
      Icon: CheckCircle2,
      className:
        "border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300",
    };
  }

  if (severity === "warning") {
    return {
      label: "tokenHub.severityWarning",
      Icon: TriangleAlert,
      className:
        "border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-300",
    };
  }

  return {
    label: "tokenHub.severityInfo",
    Icon: Info,
    className:
      "border-blue-500/25 bg-blue-500/10 text-blue-600 dark:text-blue-300",
  };
}

export function TokenHubNotificationHistoryDialog({
  open,
  onOpenChange,
  userId,
  history,
  onHistoryChange,
}: TokenHubNotificationHistoryDialogProps) {
  const { t, i18n } = useTranslation();
  const formatTime = (value: number | string) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return t("tokenHub.unknownTime");
    return new Intl.DateTimeFormat(i18n.resolvedLanguage, {
      dateStyle: "short",
      timeStyle: "medium",
    }).format(date);
  };
  const clearHistory = () => {
    clearTokenHubNotificationHistory(userId);
    onHistoryChange([]);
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
                <Bell className="h-5 w-5 text-orange-500" />
                {t("tokenHub.notificationHistory")}
              </DialogTitle>
              <DialogDescription className="mt-2">
                {t("tokenHub.notificationDescription")}
              </DialogDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={clearHistory}
              disabled={history.length === 0}
              className="shrink-0 gap-2"
            >
              <Trash2 className="h-4 w-4" />
              {t("common.clear")}
            </Button>
          </div>
        </DialogHeader>

        <div className="min-h-0 flex-auto overflow-y-auto px-6 py-5">
          <div className="space-y-3">
            {history.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border-default px-4 py-8 text-center text-sm text-muted-foreground">
                {t("tokenHub.noNotifications")}
              </div>
            ) : (
              history.map((item) => {
                const meta = severityMeta(item.severity);
                const Icon = meta.Icon;

                return (
                  <div
                    key={item.id}
                    className="rounded-lg border border-border-default bg-muted/15 p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="break-words text-sm font-medium">
                            {item.title || t("tokenHub.notification")}
                          </span>
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium",
                              meta.className,
                            )}
                          >
                            <Icon className="h-3.5 w-3.5" />
                            {t(meta.label)}
                          </span>
                        </div>
                        <div className="mt-1 break-words text-xs text-muted-foreground">
                          {item.type}
                        </div>
                      </div>
                      <div className="shrink-0 text-xs text-muted-foreground">
                        {formatTime(item.created_at)}
                      </div>
                    </div>

                    <div className="mt-3 break-words text-sm text-muted-foreground">
                      {item.message || t("tokenHub.noMessage")}
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span>
                        {t("tokenHub.received", {
                          time: formatTime(item.receivedAt),
                        })}
                      </span>
                      {item.payload_json ? (
                        <span>
                          {t("tokenHub.notificationData", {
                            keys:
                              Object.keys(item.payload_json)
                                .slice(0, 4)
                                .join(", ") || "payload",
                          })}
                        </span>
                      ) : null}
                    </div>
                  </div>
                );
              })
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
