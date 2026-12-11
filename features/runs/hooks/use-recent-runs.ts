import { useQuery } from "@tanstack/react-query";

import { getRecentRuns } from "../api/runs.api";

export const runKeys = {
  recent: (limit: number) => ["runs", "recent", limit] as const,
};

export function useRecentRuns(limit = 10) {
  return useQuery({
    queryKey: runKeys.recent(limit),
    queryFn: () => getRecentRuns(limit),
  });
}
