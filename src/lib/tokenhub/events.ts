export const TOKEN_HUB_AUTH_CHANGED_EVENT = "tokenhub-auth-changed";
export const TOKEN_HUB_NOTIFICATION_HISTORY_CHANGED_EVENT =
  "tokenhub-notification-history-changed";

export function isTauriRuntime(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean(
      (window as Window & { __TAURI_INTERNALS__?: unknown })
        .__TAURI_INTERNALS__,
    )
  );
}

export function emitTokenHubAuthChanged(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(TOKEN_HUB_AUTH_CHANGED_EVENT));
}

export function emitTokenHubNotificationHistoryChanged(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(TOKEN_HUB_NOTIFICATION_HISTORY_CHANGED_EVENT));
}
