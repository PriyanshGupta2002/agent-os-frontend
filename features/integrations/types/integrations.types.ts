export type IntegrationStatus =
  | "connected"
  | "pending"
  | "failed"
  | "expired"
  | "disconnected"
  | "error";

export interface Integration {
  id: string;
  name: string;
  provider: string;
  server_url: string | null;
  status: string;
  last_connected_at: string | null;
  created_at: string | null;
}

export interface IntegrationTool {
  name: string;
  description: string;
  input_schema: unknown;
}

export interface OAuthAttempt {
  attempt_id: string;
  authorization_url: string | null;
  callback_received: boolean;
  expires_at: string;
  status: "pending" | "connected" | "failed" | "expired";
  error: string | null;
}

export interface GithubConnectResponse {
  integration_id: string;
  attempt_id: string;
  status: "pending";
}

export interface CreateIntegrationRequest {
  name: string;
  provider: string;
  server_url: string;
  auth_type: "none" | "bearer";
  access_token?: string;
}
