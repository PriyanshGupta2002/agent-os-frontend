import type {
  MessageUsageResponse,
  UsageHistoryParams,
  UsageHistoryResponse,
  UsageSummary,
} from "../types/usage.types";

const API_BASE = "/api";

async function request<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${endpoint}`, {
    credentials: "include",
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });

  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(
      (error && error.detail) || `Request failed with status ${response.status}`,
    );
  }

  return response.json() as Promise<T>;
}

export function getUsageSummary(
  params: { from?: string; to?: string } = {},
): Promise<UsageSummary> {
  const qs = new URLSearchParams();
  if (params.from) qs.set("from", params.from);
  if (params.to) qs.set("to", params.to);
  const query = qs.toString();
  return request<UsageSummary>(
    `/usage/summary${query ? `?${query}` : ""}`,
    { cache: "no-store" },
  );
}

export function getMessageUsage(
  messageId: string,
): Promise<MessageUsageResponse> {
  return request<MessageUsageResponse>(
    `/usage/messages/${encodeURIComponent(messageId)}`,
    { cache: "no-store" },
  );
}

export function getUsageHistory(
  params: UsageHistoryParams = {},
): Promise<UsageHistoryResponse> {
  const qs = new URLSearchParams();
  if (params.from) qs.set("from", params.from);
  if (params.to) qs.set("to", params.to);
  if (params.limit) qs.set("limit", String(params.limit));
  if (params.cursor) qs.set("cursor", params.cursor);
  return request<UsageHistoryResponse>(
    `/usage/history?${qs.toString()}`,
    { cache: "no-store" },
  );
}
