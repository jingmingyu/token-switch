import { Clock3, Trash2 } from "lucide-react";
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

function formatTime(value: number): string {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(value);
}

function protocolText(protocols: TokenHubSyncAppDetail["protocols"]): string {
  const values = Object.entries(protocols).filter(([, count]) => count > 0);
  if (values.length === 0) return "无匹配协议";

  return values
    .map(
      ([protocol, count]) =>
        TOKEN_HUB_PROTOCOL_LABELS[protocol as TokenHubProtocolName] +
        " " +
        count,
    )
    .join("、");
}

function protocolListText(protocols: TokenHubProtocolName[]): string {
  if (protocols.length === 0) return "无";
  return protocols
    .map((protocol) => TOKEN_HUB_PROTOCOL_LABELS[protocol] || protocol)
    .join("、");
}

export function TokenHubSyncLogDialog({
  open,
  onOpenChange,
  logs,
  onLogsChange,
}: TokenHubSyncLogDialogProps) {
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
                同步日志
              </DialogTitle>
              <DialogDescription className="mt-2">
                查看最近的订阅资源同步结果，以及每个客户端匹配到的协议数量。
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
              清空
            </Button>
          </div>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <div className="space-y-3">
            {logs.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border-default px-4 py-8 text-center text-sm text-muted-foreground">
                暂无同步日志
              </div>
            ) : (
              logs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-lg border border-border-default bg-muted/15 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-medium">
                      {formatTime(log.createdAt)}
                    </div>
                    {log.status === "failed" ? (
                      <div className="rounded-md bg-red-500/10 px-2 py-1 text-xs font-medium text-red-500">
                        同步失败
                      </div>
                    ) : log.result ? (
                      <div className="text-xs text-muted-foreground">
                        新增 {log.result.added}，更新 {log.result.updated}，移除{" "}
                        {log.result.removed}
                        {log.result.skipped > 0
                          ? "，跳过 " + log.result.skipped
                          : ""}
                      </div>
                    ) : null}
                  </div>

                  {log.status === "failed" ? (
                    <div className="mt-3 rounded-md border border-red-500/20 bg-red-500/5 px-3 py-2 text-sm text-red-500">
                      {log.error?.unauthorized
                        ? "登录已失效，请重新登录后再同步。"
                        : log.error?.message || "同步失败"}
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
                            <div>
                              新增 {detail.added} / 更新 {detail.updated} / 移除{" "}
                              {detail.removed}
                              {detail.skipped > 0
                                ? " / 跳过 " + detail.skipped
                                : ""}
                            </div>
                            <div className="mt-1 break-words text-xs">
                              {protocolText(detail.protocols)}
                            </div>
                            {detail.noMatchReason && (
                              <div className="mt-2 rounded-md bg-amber-500/10 px-2 py-1.5 text-xs text-amber-600 dark:text-amber-300">
                                <div>{detail.noMatchReason}</div>
                                <div className="mt-1">
                                  客户端支持：
                                  {protocolListText(detail.appProtocols)}
                                </div>
                                <div>
                                  服务端端点：
                                  {protocolListText(detail.availableProtocols)}
                                </div>
                                <div>
                                  模型声明：
                                  {protocolListText(detail.declaredProtocols)}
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
            <Button variant="outline">关闭</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
