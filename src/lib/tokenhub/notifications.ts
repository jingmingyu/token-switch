import { emitTokenHubNotificationHistoryChanged } from "./events";
import type { TokenHubNotificationItem } from "./types";

const CURSOR_KEY_PREFIX = "tokenhub-notification-cursor";
const SEEN_IDS_KEY_PREFIX = "tokenhub-seen-notification-ids";
const HISTORY_KEY_PREFIX = "tokenhub-notification-history";
export const MAX_TOKEN_HUB_SEEN_NOTIFICATION_IDS = 500;
export const MAX_TOKEN_HUB_NOTIFICATION_HISTORY = 100;

export interface TokenHubNotificationHistoryEntry
  extends TokenHubNotificationItem {
  receivedAt: number;
}

function canUseLocalStorage(): boolean {
  return typeof window !== "undefined" && Boolean(window.localStorage);
}

function storageKey(prefix: string, userId: string): string {
  return prefix + ":" + encodeURIComponent(userId);
}

export function loadTokenHubNotificationCursor(userId: string): string | null {
  if (!canUseLocalStorage()) return null;
  return window.localStorage.getItem(storageKey(CURSOR_KEY_PREFIX, userId));
}

export function saveTokenHubNotificationCursor(
  userId: string,
  cursor: string | null | undefined,
): void {
  if (!canUseLocalStorage()) return;

  const key = storageKey(CURSOR_KEY_PREFIX, userId);
  if (cursor) {
    window.localStorage.setItem(key, cursor);
  } else {
    window.localStorage.removeItem(key);
  }
}

export function loadTokenHubSeenNotificationIds(userId: string): string[] {
  if (!canUseLocalStorage()) return [];

  try {
    const raw = window.localStorage.getItem(
      storageKey(SEEN_IDS_KEY_PREFIX, userId),
    );
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === "string");
  } catch {
    return [];
  }
}

export function rememberTokenHubNotificationIds(
  userId: string,
  ids: string[],
): string[] {
  const nextIds = Array.from(
    new Set([...ids, ...loadTokenHubSeenNotificationIds(userId)]),
  ).slice(0, MAX_TOKEN_HUB_SEEN_NOTIFICATION_IDS);

  if (!canUseLocalStorage()) return nextIds;

  try {
    window.localStorage.setItem(
      storageKey(SEEN_IDS_KEY_PREFIX, userId),
      JSON.stringify(nextIds),
    );
  } catch {
    // Dedupe cache is best-effort; notification polling should keep running.
  }

  return nextIds;
}

export function shouldResyncTokenHubResourcesForNotification(
  type: string,
): boolean {
  return (
    type.startsWith("provider_resource.") ||
    type.startsWith("resource.") ||
    type.startsWith("subscription.") ||
    type.startsWith("api_key.") ||
    type.startsWith("api-key.")
  );
}

export function loadTokenHubNotificationHistory(
  userId: string,
): TokenHubNotificationHistoryEntry[] {
  if (!canUseLocalStorage()) return [];

  try {
    const raw = window.localStorage.getItem(
      storageKey(HISTORY_KEY_PREFIX, userId),
    );
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is TokenHubNotificationHistoryEntry =>
        typeof entry?.id === "string" &&
        typeof entry?.type === "string" &&
        typeof entry?.title === "string" &&
        typeof entry?.message === "string" &&
        typeof entry?.severity === "string" &&
        typeof entry?.created_at === "string" &&
        typeof entry?.receivedAt === "number",
    );
  } catch {
    return [];
  }
}

export function appendTokenHubNotificationHistory(
  userId: string,
  items: TokenHubNotificationItem[],
): TokenHubNotificationHistoryEntry[] {
  const receivedAt = Date.now();
  const nextItems = items.map((item) => ({ ...item, receivedAt }));
  const existing = loadTokenHubNotificationHistory(userId);
  const nextHistory = Array.from(
    new Map(
      [...nextItems, ...existing].map((entry) => [entry.id, entry]),
    ).values(),
  ).slice(0, MAX_TOKEN_HUB_NOTIFICATION_HISTORY);

  if (canUseLocalStorage()) {
    try {
      window.localStorage.setItem(
        storageKey(HISTORY_KEY_PREFIX, userId),
        JSON.stringify(nextHistory),
      );
    } catch {
      // Notification history is a convenience UI; do not block polling.
    }
  }

  emitTokenHubNotificationHistoryChanged();
  return nextHistory;
}

export function clearTokenHubNotificationHistory(userId: string): void {
  if (canUseLocalStorage()) {
    window.localStorage.removeItem(storageKey(HISTORY_KEY_PREFIX, userId));
  }
  emitTokenHubNotificationHistoryChanged();
}
