import type { TokenHubSyncResult } from "./providers";

const TOKEN_HUB_SYNC_LOG_KEY = "tokenhub-sync-logs";
const MAX_TOKEN_HUB_SYNC_LOGS = 20;

export interface TokenHubSyncLogEntry {
  id: string;
  createdAt: number;
  status: "success" | "failed";
  result?: TokenHubSyncResult;
  error?: {
    message: string;
    unauthorized?: boolean;
  };
}

function canUseLocalStorage(): boolean {
  return typeof window !== "undefined" && Boolean(window.localStorage);
}

export function loadTokenHubSyncLogs(): TokenHubSyncLogEntry[] {
  if (!canUseLocalStorage()) return [];

  try {
    const raw = window.localStorage.getItem(TOKEN_HUB_SYNC_LOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is TokenHubSyncLogEntry =>
        typeof entry?.id === "string" &&
        typeof entry?.createdAt === "number" &&
        (entry?.status === "success" || entry?.status === "failed") &&
        (entry?.status === "failed" ||
          (typeof entry?.result?.added === "number" &&
            typeof entry?.result?.updated === "number" &&
            typeof entry?.result?.removed === "number" &&
            typeof entry?.result?.skipped === "number" &&
            Array.isArray(entry?.result?.details))),
    );
  } catch {
    return [];
  }
}

export function saveTokenHubSyncLogs(logs: TokenHubSyncLogEntry[]): void {
  if (!canUseLocalStorage()) return;

  try {
    window.localStorage.setItem(
      TOKEN_HUB_SYNC_LOG_KEY,
      JSON.stringify(logs.slice(0, MAX_TOKEN_HUB_SYNC_LOGS)),
    );
  } catch {
    // Ignore quota or privacy-mode failures; sync itself should not be blocked.
  }
}

export function appendTokenHubSyncLog(
  result: TokenHubSyncResult,
): TokenHubSyncLogEntry[] {
  const entry: TokenHubSyncLogEntry = {
    id: String(Date.now()),
    createdAt: Date.now(),
    status: "success",
    result,
  };
  const logs = [entry, ...loadTokenHubSyncLogs()].slice(
    0,
    MAX_TOKEN_HUB_SYNC_LOGS,
  );
  saveTokenHubSyncLogs(logs);
  return logs;
}

export function appendTokenHubSyncFailureLog(params: {
  message: string;
  unauthorized?: boolean;
}): TokenHubSyncLogEntry[] {
  const entry: TokenHubSyncLogEntry = {
    id: String(Date.now()),
    createdAt: Date.now(),
    status: "failed",
    error: {
      message: params.message,
      unauthorized: params.unauthorized,
    },
  };
  const logs = [entry, ...loadTokenHubSyncLogs()].slice(
    0,
    MAX_TOKEN_HUB_SYNC_LOGS,
  );
  saveTokenHubSyncLogs(logs);
  return logs;
}

export function clearTokenHubSyncLogs(): void {
  saveTokenHubSyncLogs([]);
}
