import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchTokenHubClientNotifications } from "@/lib/tokenhub/client";
import {
  appendTokenHubNotificationHistory,
  clearTokenHubNotificationHistory,
  loadTokenHubNotificationHistory,
  loadTokenHubNotificationCursor,
  loadTokenHubSeenNotificationIds,
  MAX_TOKEN_HUB_NOTIFICATION_HISTORY,
  MAX_TOKEN_HUB_SEEN_NOTIFICATION_IDS,
  rememberTokenHubNotificationIds,
  saveTokenHubNotificationCursor,
  shouldResyncTokenHubResourcesForNotification,
} from "@/lib/tokenhub/notifications";

describe("TokenHub notification storage", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("stores notification cursors per TokenHub user id", () => {
    saveTokenHubNotificationCursor("user-a", "cursor-a");
    saveTokenHubNotificationCursor("user-b", "cursor-b");

    expect(loadTokenHubNotificationCursor("user-a")).toBe("cursor-a");
    expect(loadTokenHubNotificationCursor("user-b")).toBe("cursor-b");
  });

  it("dedupes seen notification ids and keeps only the latest 500", () => {
    const oldIds = Array.from({ length: 500 }, (_, index) => "old-" + index);
    rememberTokenHubNotificationIds("user-a", oldIds);

    const nextIds = rememberTokenHubNotificationIds("user-a", [
      "new-1",
      "new-2",
      "old-0",
    ]);

    expect(nextIds).toHaveLength(MAX_TOKEN_HUB_SEEN_NOTIFICATION_IDS);
    expect(nextIds.slice(0, 3)).toEqual(["new-1", "new-2", "old-0"]);
    expect(loadTokenHubSeenNotificationIds("user-a")).toEqual(nextIds);
  });

  it("stores recent notification history per user", () => {
    const items = Array.from({ length: 105 }, (_, index) => ({
      id: "notification-" + index,
      type: "provider_resource.update",
      title: "通知 " + index,
      message: "内容 " + index,
      severity: "info" as const,
      created_at: "2026-07-12T10:00:00Z",
    }));

    const history = appendTokenHubNotificationHistory("user-a", items);
    appendTokenHubNotificationHistory("user-b", [items[0]]);

    expect(history).toHaveLength(MAX_TOKEN_HUB_NOTIFICATION_HISTORY);
    expect(history[0].id).toBe("notification-0");
    expect(loadTokenHubNotificationHistory("user-a")).toEqual(history);
    expect(loadTokenHubNotificationHistory("user-b")).toHaveLength(1);

    clearTokenHubNotificationHistory("user-a");
    expect(loadTokenHubNotificationHistory("user-a")).toEqual([]);
    expect(loadTokenHubNotificationHistory("user-b")).toHaveLength(1);
  });
});

describe("TokenHub notification resource sync matching", () => {
  it("resyncs resources for resource, subscription, and API key changes", () => {
    expect(
      shouldResyncTokenHubResourcesForNotification("provider_resource.pause"),
    ).toBe(true);
    expect(shouldResyncTokenHubResourcesForNotification("subscription.update")).toBe(
      true,
    );
    expect(shouldResyncTokenHubResourcesForNotification("api_key.rotate")).toBe(
      true,
    );
    expect(shouldResyncTokenHubResourcesForNotification("billing.invoice")).toBe(
      false,
    );
  });
});

describe("TokenHub notification API", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("calls the client-notifications endpoint with cursor and limit", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        items: [],
        next_cursor: "next",
        has_more: false,
        poll_after_seconds: 60,
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await fetchTokenHubClientNotifications({
      token: "token",
      cursor: "cursor",
      limit: 25,
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "https://tokenhub.yufamily.cn/api/user/client-notifications?limit=25&cursor=cursor",
      expect.objectContaining({
        method: "GET",
      }),
    );
    const request = fetchMock.mock.calls[0][1];
    expect(request.headers.get("Authorization")).toBe("Bearer token");
  });
});
