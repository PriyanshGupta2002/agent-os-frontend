import { apiError } from "@/lib/api/errors";
import {
  clearPendingIdempotencyKey,
  idempotencyKeyFor,
} from "@/lib/api/idempotency";
import type {
  CreateIntegrationRequest,
  GithubConnectResponse,
  Integration,
  IntegrationTool,
  OAuthAttempt,
} from "../types/integrations.types";

const API_URL = "/api/integrations";
const REQUEST_TIMEOUT_MS = 15_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function request(
  endpoint: string,
  options: RequestInit = {},
): Promise<unknown> {
  const timeoutSignal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const signal = options.signal
    ? AbortSignal.any([options.signal, timeoutSignal])
    : timeoutSignal;
  let response: Response;

  try {
    response = await fetch(`${API_URL}${endpoint}`, {
      ...options,
      signal,
      credentials: "include",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        ...options.headers,
      },
    });
  } catch (error) {
    if (signal.aborted && timeoutSignal.aborted && !options.signal?.aborted) {
      throw new Error("The integrations service timed out. Please try again.");
    }
    throw error;
  }

  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null);
    throw apiError(
      payload,
      "The integrations service could not complete this request.",
      response.headers,
    );
  }

  if (response.status === 204) {
    return undefined;
  }

  return response.json();
}

function isOAuthStatus(value: unknown): value is OAuthAttempt["status"] {
  return ["pending", "connected", "failed", "expired"].includes(String(value));
}

function parseIntegration(value: unknown): Integration {
  if (!isRecord(value)) {
    throw new Error("The integrations service returned an invalid integration.");
  }

  const id =
    typeof value.integration_id === "string"
      ? value.integration_id
      : typeof value.id === "string"
        ? value.id
        : null;
  const provider =
    typeof value.provider_name === "string"
      ? value.provider_name
      : typeof value.provider === "string"
        ? value.provider
        : null;
  const name = typeof value.name === "string" ? value.name : provider;

  if (!id || !provider || !name || typeof value.status !== "string") {
    throw new Error("The integrations service returned an invalid integration.");
  }

  return {
    id,
    name,
    provider,
    server_url: typeof value.server_url === "string" ? value.server_url : null,
    status: value.status,
    last_connected_at:
      typeof value.last_connected_at === "string"
        ? value.last_connected_at
        : null,
    created_at: typeof value.created_at === "string" ? value.created_at : null,
  };
}

function parseIntegrationList(value: unknown): Integration[] {
  const items = Array.isArray(value)
    ? value
    : isRecord(value) && Array.isArray(value.integrations)
      ? value.integrations
      : isRecord(value) && Array.isArray(value.items)
        ? value.items
        : null;

  if (!items) {
    throw new Error("The integrations service returned an invalid list.");
  }

  return items.map(parseIntegration);
}

function parseOAuthAttempt(value: unknown): OAuthAttempt {
  if (
    !isRecord(value) ||
    typeof value.attempt_id !== "string" ||
    typeof value.callback_received !== "boolean" ||
    typeof value.expires_at !== "string" ||
    !isOAuthStatus(value.status) ||
    !(
      typeof value.authorization_url === "string" ||
      value.authorization_url === null ||
      value.authorization_url === undefined
    ) ||
    !(typeof value.error === "string" || value.error === null)
  ) {
    throw new Error("The integrations service returned an invalid OAuth status.");
  }

  return {
    attempt_id: value.attempt_id,
    authorization_url:
      typeof value.authorization_url === "string"
        ? value.authorization_url
        : null,
    callback_received: value.callback_received,
    expires_at: value.expires_at,
    status: value.status,
    error: value.error,
  };
}

export async function getIntegrations(signal?: AbortSignal) {
  const result = await request("", { signal });
  return parseIntegrationList(result);
}

export async function getIntegration(integrationId: string, signal?: AbortSignal) {
  const result = await request(`/${encodeURIComponent(integrationId)}`, {
    signal,
  });
  return parseIntegration(result);
}

export async function getIntegrationTools(
  integrationId: string,
  signal?: AbortSignal,
): Promise<IntegrationTool[]> {
  const result = await request(
    `/${encodeURIComponent(integrationId)}/tools`,
    { signal },
  );
  const tools = Array.isArray(result)
    ? result
    : isRecord(result) && Array.isArray(result.tools)
      ? result.tools
      : null;

  if (!tools || !tools.every(isIntegrationTool)) {
    throw new Error("The integrations service returned an invalid tools list.");
  }

  return tools.map((tool) => ({
    name: tool.name,
    description:
      typeof tool.description === "string" ? tool.description : "",
    input_schema: tool.input_schema ?? tool.inputSchema ?? {},
  }));
}

function isIntegrationTool(
  value: unknown,
): value is {
  name: string;
  description?: string | null;
  input_schema?: unknown;
  inputSchema?: unknown;
} {
  return (
    isRecord(value) &&
    typeof value.name === "string" &&
    (typeof value.description === "string" ||
      value.description === null ||
      value.description === undefined)
  );
}

export async function createIntegration(
  data: CreateIntegrationRequest,
  idempotencyKey?: string,
): Promise<void> {
  const slot = "integrations.create";
  await request("", {
    method: "POST",
    headers: {
      "Idempotency-Key": idempotencyKeyFor(
        slot,
        JSON.stringify(data),
        idempotencyKey,
      ),
    },
    body: JSON.stringify(data),
  });
  if (!idempotencyKey?.trim()) {
    clearPendingIdempotencyKey(slot);
  }
}

export async function deleteIntegration(
  integrationId: string,
  idempotencyKey?: string,
) {
  const slot = `integrations.delete:${integrationId}`;
  await request(`/${encodeURIComponent(integrationId)}`, {
    method: "DELETE",
    headers: {
      "Idempotency-Key": idempotencyKeyFor(slot, integrationId, idempotencyKey),
    },
  });
  if (!idempotencyKey?.trim()) {
    clearPendingIdempotencyKey(slot);
  }
}

export async function startGithubConnection(
  idempotencyKey?: string,
): Promise<GithubConnectResponse> {
  const slot = "integrations.github.connect";
  const result = await request("/github/connect", {
    method: "POST",
    headers: {
      "Idempotency-Key": idempotencyKeyFor(
        slot,
        "github-connect",
        idempotencyKey,
      ),
    },
  });
  if (
    !isRecord(result) ||
    typeof result.integration_id !== "string" ||
    typeof result.attempt_id !== "string" ||
    result.status !== "pending"
  ) {
    throw new Error("The integrations service returned an invalid connection attempt.");
  }

  if (!idempotencyKey?.trim()) {
    clearPendingIdempotencyKey(slot);
  }

  return {
    integration_id: result.integration_id,
    attempt_id: result.attempt_id,
    status: "pending",
  };
}

export async function getOAuthAttempt(
  attemptId: string,
  signal?: AbortSignal,
): Promise<OAuthAttempt> {
  const result = await request(
    `/oauth/attempts/${encodeURIComponent(attemptId)}`,
    { signal },
  );
  return parseOAuthAttempt(result);
}
