import type { AppId } from "@/lib/api";

export type TokenHubProtocolName =
  | "chat"
  | "responses"
  | "anthropic"
  | "gemini";

export type TokenHubAppId = AppId;

export interface TokenHubProtocolConfig {
  base_url?: string;
  url?: string;
}

export interface TokenHubClientResourcesResponse {
  protocols: Partial<Record<TokenHubProtocolName, TokenHubProtocolConfig>>;
  items: TokenHubResourceItem[];
}

export interface TokenHubResourceItem {
  subscription_id?: string;
  resource_id: string;
  name: string;
  resource_name?: string;
  api_key: string;
  models: TokenHubModelItem[];
}

export interface TokenHubModelItem {
  name: string;
  display_name?: string;
  protocols?: TokenHubProtocolName[];
  apps?: Partial<Record<TokenHubAppId, TokenHubProtocolName[]>>;
}

export interface TokenHubUser {
  id: string;
  email: string;
  display_name?: string;
  avatar_url?: string;
  role?: string;
  status?: string;
}

export interface TokenHubAuthResponse {
  token: string;
  user: TokenHubUser;
}

export type TokenHubNotificationSeverity = "info" | "success" | "warning";

export interface TokenHubNotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  severity: TokenHubNotificationSeverity;
  payload_json?: Record<string, unknown> | null;
  created_at: string;
}

export interface TokenHubClientNotificationsResponse {
  items: TokenHubNotificationItem[];
  next_cursor?: string | null;
  has_more: boolean;
  poll_after_seconds: number;
}

export interface TokenHubProviderModel {
  id: string;
  name: string;
}

export interface TokenHubGeneratedProvider {
  id: string;
  name: string;
  apiKey: string;
  baseURL: string;
  models: TokenHubProviderModel[];
  protocol: TokenHubProtocolName;
  source: "tokenhub";
  resourceId: string;
  subscriptionId?: string;
  resourceName: string;
}
