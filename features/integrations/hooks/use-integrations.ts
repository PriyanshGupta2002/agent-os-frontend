import { useQuery } from "@tanstack/react-query";

import {
  getIntegration,
  getIntegrationTools,
  getIntegrations,
} from "../api/integrations.api";

export const integrationKeys = {
  all: ["integrations"] as const,
  detail: (id: string) => ["integrations", id] as const,
  tools: (id: string) => ["integrations", id, "tools"] as const,
};

export function useIntegrations() {
  return useQuery({
    queryKey: integrationKeys.all,
    queryFn: ({ signal }) => getIntegrations(signal),
  });
}

export function useIntegrationDetails(integrationId: string | null) {
  const enabled = integrationId !== null;

  const integrationQuery = useQuery({
    queryKey: integrationKeys.detail(integrationId ?? ""),
    queryFn: ({ signal }) => getIntegration(integrationId!, signal),
    enabled,
  });
  const toolsQuery = useQuery({
    queryKey: integrationKeys.tools(integrationId ?? ""),
    queryFn: ({ signal }) => getIntegrationTools(integrationId!, signal),
    enabled,
  });

  return { integrationQuery, toolsQuery };
}
