import { useCallback, useEffect, useMemo, useState } from "react";
import { ClipboardList, LogIn, Loader2, LogOut, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  clearTokenHubAuth,
  fetchTokenHubClientResources,
  loadTokenHubAuth,
  type StoredTokenHubAuth,
} from "@/lib/tokenhub/client";
import {
  syncTokenHubProvidersForApps,
  type TokenHubSyncResult,
} from "@/lib/tokenhub/providers";
import {
  appendTokenHubSyncLog,
  loadTokenHubSyncLogs,
  type TokenHubSyncLogEntry,
} from "@/lib/tokenhub/syncLogs";
import { TokenHubLoginDialog } from "./TokenHubLoginDialog";
import { TokenHubSyncLogDialog } from "./TokenHubSyncLogDialog";

interface TokenHubAccountButtonProps {
  onSynced?: () => void | Promise<void>;
}

function initials(auth: StoredTokenHubAuth): string {
  const source = auth.user.display_name || auth.user.email || "T";
  return source.trim().slice(0, 1).toUpperCase() || "T";
}

export function TokenHubAccountButton({
  onSynced,
}: TokenHubAccountButtonProps) {
  const [auth, setAuth] = useState<StoredTokenHubAuth | null>(null);
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [isLogOpen, setIsLogOpen] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncLogs, setSyncLogs] = useState<TokenHubSyncLogEntry[]>([]);

  const reloadAuth = useCallback(async () => {
    setAuth(await loadTokenHubAuth());
  }, []);

  useEffect(() => {
    void reloadAuth();
    setSyncLogs(loadTokenHubSyncLogs());
  }, [reloadAuth]);

  const displayName = useMemo(
    () => auth?.user.display_name || auth?.user.email || "TokenHub",
    [auth],
  );

  const recordSyncResult = useCallback((result: TokenHubSyncResult) => {
    setSyncLogs(appendTokenHubSyncLog(result));
  }, []);

  const syncResources = async () => {
    if (!auth?.token) return;

    setIsSyncing(true);
    try {
      const resources = await fetchTokenHubClientResources(auth.token);
      const result = await syncTokenHubProvidersForApps(resources);
      recordSyncResult(result);
      await onSynced?.();
      toast.success(
        "TokenHub 同步完成：新增 " +
          result.added +
          "，更新 " +
          result.updated +
          "，移除 " +
          result.removed,
        { closeButton: true },
      );
      if (result.skipped > 0) {
        toast.warning("有 " + result.skipped + " 个资源暂不支持，已跳过");
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      toast.error("TokenHub 同步失败：" + message);
    } finally {
      setIsSyncing(false);
    }
  };

  const logout = async () => {
    await clearTokenHubAuth();
    setAuth(null);
    toast.success("已退出 TokenHub");
  };

  if (!auth) {
    return (
      <>
        <Button
          onClick={() => setIsLoginOpen(true)}
          size="sm"
          variant="ghost"
          className="h-8 gap-1.5 rounded-full px-3 text-orange-600 hover:bg-orange-500/10 hover:text-orange-700 dark:text-orange-400 dark:hover:text-orange-300"
          title="登录并同步订阅资源"
        >
          <LogIn className="h-4 w-4" />
          登录
        </Button>
        <TokenHubLoginDialog
          open={isLoginOpen}
          onOpenChange={setIsLoginOpen}
          onAuthenticated={(nextAuth) => setAuth(nextAuth)}
          onSyncResult={recordSyncResult}
          onSynced={onSynced}
        />
      </>
    );
  }

  const lastSync = syncLogs[0]?.result ?? null;

  return (
    <>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            size="icon"
            variant="ghost"
            className="h-8 w-8 overflow-hidden rounded-full border border-orange-500/30 bg-orange-500/10 p-0 text-orange-600 hover:bg-orange-500/20 dark:text-orange-300"
            title="TokenHub 账户"
          >
            {auth.user.avatar_url ? (
              <img
                src={auth.user.avatar_url}
                alt={displayName}
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="text-sm font-semibold">{initials(auth)}</span>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-72 p-0">
          <div className="border-b border-border-default px-4 py-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-orange-500/15 text-orange-600 dark:text-orange-300">
                {auth.user.avatar_url ? (
                  <img
                    src={auth.user.avatar_url}
                    alt={displayName}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className="font-semibold">{initials(auth)}</span>
                )}
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{displayName}</div>
                <div className="truncate text-xs text-muted-foreground">
                  {auth.user.email}
                </div>
              </div>
            </div>
          </div>
          {lastSync && (
            <div className="border-b border-border-default px-4 py-3 text-xs">
              <div className="mb-1 font-medium text-foreground">上次同步</div>
              <div className="text-muted-foreground">
                新增 {lastSync.added}，更新 {lastSync.updated}，移除{" "}
                {lastSync.removed}
                {lastSync.skipped > 0 ? "，跳过 " + lastSync.skipped : ""}
              </div>
            </div>
          )}
          <div className="space-y-1 p-2">
            <Button
              variant="ghost"
              className="w-full justify-start gap-2"
              onClick={() => setIsLogOpen(true)}
            >
              <ClipboardList className="h-4 w-4" />
              同步日志
            </Button>
            <Button
              variant="ghost"
              className="w-full justify-start gap-2"
              onClick={() => void syncResources()}
              disabled={isSyncing}
            >
              {isSyncing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              刷新订阅资源
            </Button>
            <Button
              variant="ghost"
              className="w-full justify-start gap-2 text-destructive hover:text-destructive"
              onClick={() => void logout()}
            >
              <LogOut className="h-4 w-4" />
              退出登录
            </Button>
          </div>
        </PopoverContent>
      </Popover>
      <TokenHubSyncLogDialog
        open={isLogOpen}
        onOpenChange={setIsLogOpen}
        logs={syncLogs}
        onLogsChange={setSyncLogs}
      />
    </>
  );
}
