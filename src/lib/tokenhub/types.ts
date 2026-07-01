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
  resource_id: string;
  name: string;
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

export interface TokenHubGeneratedProvider {
  id: string;
  name: string;
  apiKey: string;
  baseURL: string;
  model: string;
  displayName?: string;
  protocol: TokenHubProtocolName;
  source: "tokenhub";
  resourceId: string;
  resourceName: string;
}
