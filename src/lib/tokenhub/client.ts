import { invoke } from "@tauri-apps/api/core";
import type {
  TokenHubAuthResponse,
  TokenHubClientNotificationsResponse,
  TokenHubClientResourcesResponse,
  TokenHubUser,
} from "./types";

export const TOKEN_HUB_BASE_URL = "https://tokenhub.yufamily.cn";

export interface StoredTokenHubAuth {
  token: string;
  user: TokenHubUser;
}

export class TokenHubApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "TokenHubApiError";
    this.status = status;
  }
}

export function isTokenHubUnauthorizedError(error: unknown): boolean {
  return error instanceof TokenHubApiError && error.status === 401;
}

function readErrorMessage(data: unknown): string {
  if (!data || typeof data !== "object") return "request_failed";
  const record = data as Record<string, unknown>;
  const message = record.message || record.error || record.code;
  return typeof message === "string" ? message : "request_failed";
}

export async function tokenHubRequest<T>(
  path: string,
  options: RequestInit & { token?: string } = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set("Content-Type", "application/json");

  if (options.token) {
    headers.set("Authorization", `Bearer ${options.token}`);
  }

  const response = await fetch(`${TOKEN_HUB_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new TokenHubApiError(readErrorMessage(data), response.status);
  }

  return data as T;
}

export async function loginTokenHub(
  email: string,
  password: string,
): Promise<TokenHubAuthResponse> {
  return tokenHubRequest<TokenHubAuthResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export async function sendTokenHubEmailCode(email: string): Promise<void> {
  await tokenHubRequest("/api/auth/email-code", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export async function registerTokenHub(params: {
  email: string;
  password: string;
  display_name: string;
  email_code: string;
}): Promise<TokenHubAuthResponse> {
  return tokenHubRequest<TokenHubAuthResponse>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify(params),
  });
}

export async function sendTokenHubPasswordResetCode(
  email: string,
): Promise<void> {
  await tokenHubRequest("/api/auth/password-reset-code", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export async function resetTokenHubPassword(params: {
  email: string;
  password: string;
  email_code: string;
}): Promise<void> {
  await tokenHubRequest("/api/auth/reset-password", {
    method: "POST",
    body: JSON.stringify(params),
  });
}

export async function fetchTokenHubMe(token: string): Promise<TokenHubUser> {
  return tokenHubRequest<TokenHubUser>("/api/auth/me", {
    method: "GET",
    token,
  });
}

export async function fetchTokenHubClientResources(
  token: string,
): Promise<TokenHubClientResourcesResponse> {
  return tokenHubRequest<TokenHubClientResourcesResponse>(
    "/api/user/client-resources",
    {
      method: "GET",
      token,
    },
  );
}

export async function fetchTokenHubClientNotifications(params: {
  token: string;
  cursor?: string | null;
  limit?: number;
}): Promise<TokenHubClientNotificationsResponse> {
  const searchParams = new URLSearchParams();
  searchParams.set("limit", String(params.limit ?? 50));
  if (params.cursor) {
    searchParams.set("cursor", params.cursor);
  }

  return tokenHubRequest<TokenHubClientNotificationsResponse>(
    "/api/user/client-notifications?" + searchParams.toString(),
    {
      method: "GET",
      token: params.token,
    },
  );
}

export async function saveTokenHubAuth(
  auth: StoredTokenHubAuth,
): Promise<void> {
  await invoke("save_token_hub_auth", { auth });
}

export async function loadTokenHubAuth(): Promise<StoredTokenHubAuth | null> {
  return await invoke("get_token_hub_auth");
}

export async function clearTokenHubAuth(): Promise<void> {
  await invoke("clear_token_hub_auth");
}
