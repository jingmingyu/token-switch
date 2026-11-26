import { useCallback, useEffect, useMemo, useState } from "react";
import { Bell, ClipboardList, LogIn, Loader2, LogOut, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  clearTokenHubAuth,
  fetchTokenHubClientResources,
  isTokenHubUnauthorizedError,
  loadTokenHubAuth,
  type StoredTokenHubAuth,
} from "@/lib/tokenhub/client";
import {
  emitTokenHubAuthChanged,
  isTauriRuntime,
  TOKEN_HUB_NOTIFICATION_HISTORY_CHANGED_EVENT,
} from "@/lib/tokenhub/events";
import {
  loadTokenHubNotificationHistory,
  type TokenHubNotificationHistoryEntry,
} from "@/lib/tokenhub/notifications";
import {
  syncTokenHubProvidersForApps,
  type TokenHubSyncResult,
} from "@/lib/tokenhub/providers";
import {
  appendTokenHubSyncFailureLog,
  appendTokenHubSyncLog,
  clearTokenHubSyncLogs,
  loadTokenHubSyncLogs,
  type TokenHubSyncLogEntry,
} from "@/lib/tokenhub/syncLogs";
import type { TokenHubClientResourcesResponse } from "@/lib/tokenhub/types";
import { TokenHubLoginDialog } from "./TokenHubLoginDialog";
import { TokenHubNotificationHistoryDialog } from "./TokenHubNotificationHistoryDialog";
import { TokenHubSyncLogDialog } from "./TokenHubSyncLogDialog";

interface TokenHubAccountButtonProps {
  onSynced?: () => void | Promise<void>;
}

function initials(auth: StoredTokenHubAuth): string {
  const source = auth.user.email || auth.user.display_name || "T";
  return source.trim().slice(0, 1).toUpperCase() || "T";
}

export function TokenHubAccountButton({
  onSynced,
}: TokenHubAccountButtonProps) {
  const [auth, setAuth] = useState<StoredTokenHubAuth | null>(null);
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [isLogOpen, setIsLogOpen] = useState(false);
  const [isNotificationHistoryOpen, setIsNotificationHistoryOpen] =
    useState(false);
  const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [syncLogs, setSyncLogs] = useState<TokenHubSyncLogEntry[]>([]);
  const [notificationHistory, setNotificationHistory] = useState<
    TokenHubNotificationHistoryEntry[]
  >([]);

  const reloadAuth = useCallback(async () => {
    if (!isTauriRuntime()) return;

    try {
      const nextAuth = await loadTokenHubAuth();
      setAuth(nextAuth);
      setNotificationHistory(
        nextAuth?.user.id ? loadTokenHubNotificationHistory(nextAuth.user.id) : [],
      );
    } catch (error) {
      console.warn("[TokenHub] Failed to load stored auth", error);
      setAuth(null);
      setNotificationHistory([]);
    }
  }, []);

  useEffect(() => {
    void reloadAuth();
    setSyncLogs(loadTokenHubSyncLogs());
  }, [reloadAuth]);

  useEffect(() => {
    const updateHistory = () => {
      setNotificationHistory(
        auth?.user.id ? loadTokenHubNotificationHistory(auth.user.id) : [],
      );
    };

    updateHistory();
    window.addEventListener(
      TOKEN_HUB_NOTIFICATION_HISTORY_CHANGED_EVENT,
      updateHistory,
    );
    return () => {
      window.removeEventListener(
        TOKEN_HUB_NOTIFICATION_HISTORY_CHANGED_EVENT,
        updateHistory,
      );
    };
  }, [auth?.user.id]);

  const displayName = useMemo(
    () => auth?.user.display_name || auth?.user.email || "TokenHub",
    [auth],
  );

  const recordSyncResult = useCallback((result: TokenHubSyncResult) => {
    setSyncLogs(appendTokenHubSyncLog(result));
  }, []);

  const recordSyncFailure = useCallback(
    (message: string, unauthorized = false) => {
      setSyncLogs(appendTokenHubSyncFailureLog({ message, unauthorized }));
    },
    [],
  );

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
      const unauthorized = isTokenHubUnauthorizedError(error);
      recordSyncFailure(message, unauthorized);
      if (unauthorized) {
        await clearTokenHubAuth();
        setAuth(null);
        emitTokenHubAuthChanged();
        toast.error("TokenHub 登录已失效，请重新登录");
      } else {
        toast.error("TokenHub 同步失败：" + message);
      }
    } finally {
      setIsSyncing(false);
    }
  };

  const logout = async () => {
    setIsLoggingOut(true);
    try {
      const emptyResources: TokenHubClientResourcesResponse = {
        protocols: {},
        items: [],
      };
      const result = await syncTokenHubProvidersForApps(emptyResources);
      await clearTokenHubAuth();
      clearTokenHubSyncLogs();
      setSyncLogs([]);
      setNotificationHistory([]);
      setAuth(null);
      emitTokenHubAuthChanged();
      await onSynced?.();
      toast.success(
        "已退出 TokenHub，并移除 " + result.removed + " 个托管配置",
        { closeButton: true },
      );
      setIsLogoutConfirmOpen(false);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      toast.error("退出失败：" + message);
    } finally {
      setIsLoggingOut(false);
    }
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
          onAuthenticated={(nextAuth) => {
            setAuth(nextAuth);
            setNotificationHistory(loadTokenHubNotificationHistory(nextAuth.user.id));
            emitTokenHubAuthChanged();
          }}
          onSyncResult={recordSyncResult}
          onSyncFailure={recordSyncFailure}
          onAuthInvalid={() => {
            setAuth(null);
            setNotificationHistory([]);
            emitTokenHubAuthChanged();
          }}
          onSynced={onSynced}
        />
      </>
    );
  }

  const lastSync = syncLogs.find((log) => log.status === "success")?.result ?? null;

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
              onClick={() => setIsNotificationHistoryOpen(true)}
            >
              <Bell className="h-4 w-4" />
              通知历史
              {notificationHistory.length > 0 ? (
                <span className="ml-auto rounded-full bg-orange-500/15 px-2 py-0.5 text-xs text-orange-600 dark:text-orange-300">
                  {notificationHistory.length}
                </span>
              ) : null}
            </Button>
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
              onClick={() => setIsLogoutConfirmOpen(true)}
              disabled={isLoggingOut}
            >
              {isLoggingOut ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <LogOut className="h-4 w-4" />
              )}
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
      <TokenHubNotificationHistoryDialog
        open={isNotificationHistoryOpen}
        onOpenChange={setIsNotificationHistoryOpen}
        userId={auth.user.id}
        history={notificationHistory}
        onHistoryChange={setNotificationHistory}
      />
      <ConfirmDialog
        isOpen={isLogoutConfirmOpen}
        title="退出 TokenHub"
        message={
          "退出后会清除当前登录态，并移除所有 TokenHub 托管配置。\n\n这些配置等价于服务端下发空资源列表后同步删除；手动创建的 Provider 不会受影响。"
        }
        confirmText={isLoggingOut ? "退出中..." : "退出并移除"}
        cancelText="取消"
        variant="destructive"
        onConfirm={() => void logout()}
        onCancel={() => {
          if (!isLoggingOut) setIsLogoutConfirmOpen(false);
        }}
      />
    </>
  );
}
