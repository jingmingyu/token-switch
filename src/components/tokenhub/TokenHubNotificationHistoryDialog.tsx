import { Bell, CheckCircle2, Info, Trash2, TriangleAlert } from "lucide-react";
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

function formatTime(value: number | string): string {
  const date = typeof value === "number" ? new Date(value) : new Date(value);
  if (Number.isNaN(date.getTime())) return "未知时间";

  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(date);
}

function severityMeta(severity: TokenHubNotificationHistoryEntry["severity"]) {
  if (severity === "success") {
    return {
      label: "成功",
      Icon: CheckCircle2,
      className:
        "border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300",
    };
  }

  if (severity === "warning") {
    return {
      label: "提醒",
      Icon: TriangleAlert,
      className:
        "border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-300",
    };
  }

  return {
    label: "通知",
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
                通知历史
              </DialogTitle>
              <DialogDescription className="mt-2">
                查看最近收到的 TokenHub 通知，以及资源状态变化触发的同步提示。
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
              清空
            </Button>
          </div>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <div className="space-y-3">
            {history.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border-default px-4 py-8 text-center text-sm text-muted-foreground">
                暂无通知历史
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
                            {item.title || "TokenHub 通知"}
                          </span>
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium",
                              meta.className,
                            )}
                          >
                            <Icon className="h-3.5 w-3.5" />
                            {meta.label}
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
                      {item.message || "无通知内容"}
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span>接收：{formatTime(item.receivedAt)}</span>
                      {item.payload_json ? (
                        <span>
                          数据：
                          {Object.keys(item.payload_json).slice(0, 4).join("、") ||
                            "payload"}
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
            <Button variant="outline">关闭</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
