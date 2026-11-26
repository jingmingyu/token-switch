import { useCallback, useEffect, useRef } from "react";
import i18n from "i18next";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import { toast } from "sonner";
import {
  clearTokenHubAuth,
  fetchTokenHubClientNotifications,
  fetchTokenHubClientResources,
  isTokenHubUnauthorizedError,
  loadTokenHubAuth,
  type StoredTokenHubAuth,
} from "@/lib/tokenhub/client";
import {
  emitTokenHubAuthChanged,
  isTauriRuntime,
  TOKEN_HUB_AUTH_CHANGED_EVENT,
} from "@/lib/tokenhub/events";
import {
  loadTokenHubNotificationCursor,
  loadTokenHubSeenNotificationIds,
  appendTokenHubNotificationHistory,
  rememberTokenHubNotificationIds,
  saveTokenHubNotificationCursor,
  shouldResyncTokenHubResourcesForNotification,
} from "@/lib/tokenhub/notifications";
import {
  syncTokenHubProvidersForApps,
  type TokenHubSyncResult,
} from "@/lib/tokenhub/providers";
import {
  appendTokenHubSyncFailureLog,
  appendTokenHubSyncLog,
} from "@/lib/tokenhub/syncLogs";
import type { TokenHubNotificationItem } from "@/lib/tokenhub/types";

interface TokenHubNotificationSyncProps {
  onResourcesSynced?: () => void | Promise<void>;
}

const NOTIFICATION_PAGE_LIMIT = 50;
const DEFAULT_POLL_AFTER_SECONDS = 60;
const MIN_RETRY_DELAY_MS = 30_000;
const MAX_RETRY_DELAY_MS = 10 * 60_000;

function pollDelayMs(seconds: number): number {
  const baseMs = Math.max(5, seconds || DEFAULT_POLL_AFTER_SECONDS) * 1000;
  const jitterMs = Math.random() * Math.min(15_000, baseMs * 0.2);
  return baseMs + jitterMs;
}

function retryDelayMs(attempt: number): number {
  return Math.min(MAX_RETRY_DELAY_MS, MIN_RETRY_DELAY_MS * 2 ** attempt);
}

async function canSendDesktopNotification(): Promise<boolean> {
  try {
    if (await isPermissionGranted()) return true;
    return (await requestPermission()) === "granted";
  } catch (error) {
    console.warn("[TokenHub] Failed to request notification permission", error);
    return false;
  }
}

async function notifyTokenHubItem(
  item: TokenHubNotificationItem,
): Promise<void> {
  if (!(await canSendDesktopNotification())) return;

  sendNotification({
    title: item.title || i18n.t("tokenHub.notification"),
    body: item.message || item.type,
  });
}

export function TokenHubNotificationSync({
  onResourcesSynced,
}: TokenHubNotificationSyncProps) {
  const timerRef = useRef<number | null>(null);
  const inFlightRef = useRef(false);
  const retryAttemptRef = useRef(0);
  const activeUserIdRef = useRef<string | null>(null);
  const onResourcesSyncedRef = useRef(onResourcesSynced);

  useEffect(() => {
    onResourcesSyncedRef.current = onResourcesSynced;
  }, [onResourcesSynced]);

  const clearTimer = useCallback(() => {
    if (timerRef.current === null) return;
    window.clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  const clearRuntimeState = useCallback(() => {
    clearTimer();
    inFlightRef.current = false;
    retryAttemptRef.current = 0;
    activeUserIdRef.current = null;
  }, [clearTimer]);

  const schedule = useCallback(
    (delayMs: number, reason: string, runner: (reason: string) => void) => {
      clearTimer();
      timerRef.current = window.setTimeout(() => runner(reason), delayMs);
    },
    [clearTimer],
  );

  const resyncResources = useCallback(
    async (auth: StoredTokenHubAuth): Promise<TokenHubSyncResult> => {
      const resources = await fetchTokenHubClientResources(auth.token);
      const result = await syncTokenHubProvidersForApps(resources);
      appendTokenHubSyncLog(result);
      await onResourcesSyncedRef.current?.();
      return result;
    },
    [],
  );

  const runSync = useCallback(
    async (reason: string) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;

      try {
        const auth = await loadTokenHubAuth();
        if (!auth?.token || !auth.user?.id) {
          clearRuntimeState();
          return;
        }

        const userId = auth.user.id;
        if (activeUserIdRef.current !== userId) {
          retryAttemptRef.current = 0;
          activeUserIdRef.current = userId;
        }

        let cursor = loadTokenHubNotificationCursor(userId);
        let pollAfterSeconds = DEFAULT_POLL_AFTER_SECONDS;

        while (true) {
          const response = await fetchTokenHubClientNotifications({
            token: auth.token,
            cursor,
            limit: NOTIFICATION_PAGE_LIMIT,
          });
          pollAfterSeconds =
            response.poll_after_seconds || DEFAULT_POLL_AFTER_SECONDS;

          const seenIds = new Set(loadTokenHubSeenNotificationIds(userId));
          const newItems = response.items.filter(
            (item) => !seenIds.has(item.id),
          );
          let needsResourceResync = false;

          for (const item of newItems) {
            await notifyTokenHubItem(item);
            needsResourceResync =
              needsResourceResync ||
              shouldResyncTokenHubResourcesForNotification(item.type);
          }

          if (needsResourceResync) {
            await resyncResources(auth);
          }

          if (newItems.length > 0) {
            appendTokenHubNotificationHistory(userId, newItems);
            rememberTokenHubNotificationIds(
              userId,
              newItems.map((item) => item.id),
            );
          }
          saveTokenHubNotificationCursor(userId, response.next_cursor);

          if (!response.has_more || !response.next_cursor) break;
          cursor = response.next_cursor;
        }

        retryAttemptRef.current = 0;
        schedule(pollDelayMs(pollAfterSeconds), "poll", runSync);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (isTokenHubUnauthorizedError(error)) {
          await clearTokenHubAuth();
          clearRuntimeState();
          emitTokenHubAuthChanged();
          appendTokenHubSyncFailureLog({ message, unauthorized: true });
          toast.error(i18n.t("tokenHub.sessionExpired"));
          return;
        }

        appendTokenHubSyncFailureLog({ message });
        const delay = retryDelayMs(retryAttemptRef.current);
        retryAttemptRef.current += 1;
        console.warn(
          `[TokenHub] Notification sync failed during ${reason}, retrying in ${Math.round(
            delay / 1000,
          )}s`,
          error,
        );
        schedule(delay, "retry", runSync);
      } finally {
        inFlightRef.current = false;
      }
    },
    [clearRuntimeState, resyncResources, schedule],
  );

  useEffect(() => {
    if (!isTauriRuntime()) return;

    void runSync("startup");

    const handleAuthChanged = () => {
      void loadTokenHubAuth().then((auth) => {
        if (!auth?.token) {
          clearRuntimeState();
          return;
        }
        void runSync("auth-changed");
      });
    };
    const handleOnline = () => void runSync("network-online");
    const handleVisible = () => {
      if (document.visibilityState === "visible") {
        void runSync("window-visible");
      }
    };

    window.addEventListener(TOKEN_HUB_AUTH_CHANGED_EVENT, handleAuthChanged);
    window.addEventListener("online", handleOnline);
    document.addEventListener("visibilitychange", handleVisible);

    let unlistenFocus: (() => void) | undefined;
    let mounted = true;

    void getCurrentWindow()
      .onFocusChanged(({ payload }) => {
        if (payload) {
          void runSync("window-focus");
        }
      })
      .then((unlisten) => {
        if (!mounted) {
          unlisten();
          return;
        }
        unlistenFocus = unlisten;
      })
      .catch((error) => {
        console.warn("[TokenHub] Failed to subscribe window focus", error);
      });

    return () => {
      mounted = false;
      clearRuntimeState();
      window.removeEventListener(
        TOKEN_HUB_AUTH_CHANGED_EVENT,
        handleAuthChanged,
      );
      window.removeEventListener("online", handleOnline);
      document.removeEventListener("visibilitychange", handleVisible);
      unlistenFocus?.();
    };
  }, [clearRuntimeState, runSync]);

  return null;
}
