import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Bell,
  ClipboardList,
  LogIn,
  Loader2,
  LogOut,
  RefreshCw,
} from "lucide-react";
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
  TOKEN_HUB_AUTH_CHANGED_EVENT,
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
import { cn } from "@/lib/utils";
import { TokenHubLoginDialog } from "./TokenHubLoginDialog";
import { TokenHubNotificationHistoryDialog } from "./TokenHubNotificationHistoryDialog";
import { TokenHubSyncLogDialog } from "./TokenHubSyncLogDialog";

interface TokenHubAccountButtonProps {
  compact?: boolean;
  onSynced?: () => void | Promise<void>;
}

function initials(auth: StoredTokenHubAuth): string {
  const source = auth.user.email || auth.user.display_name || "T";
  return source.trim().slice(0, 1).toUpperCase() || "T";
}

export function TokenHubAccountButton({
  compact = false,
  onSynced,
}: TokenHubAccountButtonProps) {
  const { t } = useTranslation();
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
        nextAuth?.user.id
          ? loadTokenHubNotificationHistory(nextAuth.user.id)
          : [],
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
    const onAuthChanged = () => void reloadAuth();
    window.addEventListener(TOKEN_HUB_AUTH_CHANGED_EVENT, onAuthChanged);
    return () =>
      window.removeEventListener(TOKEN_HUB_AUTH_CHANGED_EVENT, onAuthChanged);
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
      toast.success(t("tokenHub.syncSuccess", { ...result }), {
        closeButton: true,
      });
      if (result.skipped > 0) {
        toast.warning(t("tokenHub.syncSkipped", { skipped: result.skipped }));
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const unauthorized = isTokenHubUnauthorizedError(error);
      recordSyncFailure(message, unauthorized);
      if (unauthorized) {
        await clearTokenHubAuth();
        setAuth(null);
        emitTokenHubAuthChanged();
        toast.error(t("tokenHub.sessionExpired"));
      } else {
        toast.error(t("tokenHub.syncError", { message }));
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
      if (result.skipped > 0) {
        await onSynced?.();
        const apps = result.details
          .filter((detail) => detail.skipped > 0)
          .map((detail) => detail.appId)
          .join("、");
        throw new Error(t("tokenHub.logoutBlocked", { apps }));
      }
      await clearTokenHubAuth();
      clearTokenHubSyncLogs();
      setSyncLogs([]);
      setNotificationHistory([]);
      setAuth(null);
      emitTokenHubAuthChanged();
      await onSynced?.();
      toast.success(t("tokenHub.logoutSuccess", { removed: result.removed }), {
        closeButton: true,
      });
      setIsLogoutConfirmOpen(false);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      toast.error(t("tokenHub.logoutError", { message }));
    } finally {
      setIsLoggingOut(false);
    }
  };

  if (!auth) {
    return (
      <>
        <Button
          onClick={() => setIsLoginOpen(true)}
          size={compact ? "icon-compact" : "compact"}
          variant="ghost"
          className={compact ? undefined : "w-full justify-start"}
          aria-label={t("tokenHub.login")}
          title={compact ? t("tokenHub.login") : undefined}
        >
          <LogIn className="h-4 w-4" />
          {!compact && t("tokenHub.login")}
        </Button>
        <TokenHubLoginDialog
          open={isLoginOpen}
          onOpenChange={setIsLoginOpen}
          onAuthenticated={(nextAuth) => {
            setAuth(nextAuth);
            setNotificationHistory(
              loadTokenHubNotificationHistory(nextAuth.user.id),
            );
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

  const lastSync =
    syncLogs.find((log) => log.status === "success")?.result ?? null;

  return (
    <>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            size={compact ? "icon-compact" : "compact"}
            variant="ghost"
            className={cn(!compact && "w-full min-w-0 justify-start")}
            aria-label={t("tokenHub.account")}
            title={compact ? t("tokenHub.account") : undefined}
          >
            <span className="flex size-5 shrink-0 items-center justify-center overflow-hidden rounded-full bg-action/15 text-caption font-semibold text-action-text">
              {auth.user.avatar_url ? (
                <img
                  src={auth.user.avatar_url}
                  alt=""
                  className="size-full object-cover"
                />
              ) : (
                initials(auth)
              )}
            </span>
            {!compact && (
              <span className="min-w-0 truncate">{displayName}</span>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent side="right" align="end" className="w-72 p-0">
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
                <div className="truncate text-sm font-medium">
                  {displayName}
                </div>
                <div className="truncate text-xs text-muted-foreground">
                  {auth.user.email}
                </div>
              </div>
            </div>
          </div>
          {lastSync && (
            <div className="border-b border-border-default px-4 py-3 text-xs">
              <div className="mb-1 font-medium text-foreground">
                {t("tokenHub.lastSync")}
              </div>
              <div className="text-muted-foreground">
                {t("tokenHub.syncCounts", { ...lastSync })}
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
              {t("tokenHub.notificationHistory")}
              {notificationHistory.length > 0 ? (
                <span className="ml-auto rounded-full bg-orange-500/15 px-2 py-0.5 text-xs text-orange-600 dark:text-orange-300">
                  {notificationHistory.length}
                </span>
              ) : null}
            </Button>
            <Button
              variant="ghost"
              className="w-full justify-start gap-2"
              onClick={() => {
                setSyncLogs(loadTokenHubSyncLogs());
                setIsLogOpen(true);
              }}
            >
              <ClipboardList className="h-4 w-4" />
              {t("tokenHub.syncLog")}
            </Button>
            <Button
              variant="ghost"
              className="w-full justify-start gap-2"
              onClick={() => void syncResources()}
              disabled={isSyncing || isLoggingOut}
            >
              {isSyncing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              {t("tokenHub.refresh")}
            </Button>
            <Button
              variant="ghost"
              className="w-full justify-start gap-2 text-destructive hover:text-destructive"
              onClick={() => setIsLogoutConfirmOpen(true)}
              disabled={isLoggingOut || isSyncing}
            >
              {isLoggingOut ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <LogOut className="h-4 w-4" />
              )}
              {t("tokenHub.logout")}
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
        title={t("tokenHub.logout")}
        message={t("tokenHub.logoutDescription")}
        confirmText={
          isLoggingOut ? t("common.loading") : t("tokenHub.logoutAndRemove")
        }
        cancelText={t("common.cancel")}
        variant="destructive"
        onConfirm={() => void logout()}
        onCancel={() => {
          if (!isLoggingOut) setIsLogoutConfirmOpen(false);
        }}
      />
    </>
  );
}
