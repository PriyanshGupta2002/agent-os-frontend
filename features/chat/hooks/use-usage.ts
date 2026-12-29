"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";

import { getUsageSummary, getMessageUsage, getUsageHistory } from "@/features/usage/api/usage.api";

export const usageKeys = {
  summary: (from?: string, to?: string) => ["usage", "summary", from ?? "null", to ?? "null"] as const,
  message: (messageId: string) => ["usage", "message", messageId] as const,
};

export function useUsageSummary(from?: string, to?: string) {
  return useQuery({
    queryKey: usageKeys.summary(from, to),
    queryFn: () => getUsageSummary({ from, to }),
    enabled: true,
  });
}

export function useMessageUsage(
  messageId?: string,
  options: { pollUntilAvailable?: boolean } = {},
) {
  return useQuery({
    queryKey: usageKeys.message(messageId ?? ""),
    queryFn: () => getMessageUsage(messageId!),
    enabled: Boolean(messageId),
    refetchInterval: (query) => {
      if (!options.pollUntilAvailable) return false;
      if (query.state.data?.usage_available) return false;
      return query.state.dataUpdateCount < 5 ? 2000 : false;
    },
  });
}

export function useUsageHistoryInfinite(params: { from?: string; to?: string; limit?: number }) {
  return useInfiniteQuery({
    queryKey: ["usage", "history", "infinite", params] as const,
    queryFn: ({ pageParam }) => getUsageHistory({ ...params, cursor: pageParam ?? undefined }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.next_cursor ?? undefined,
  });
}