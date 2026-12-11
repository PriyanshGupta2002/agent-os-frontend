import { useQuery } from "@tanstack/react-query";

import { getConversationMessages } from "@/features/conversations/api/conversations.api";

export const messageKeys = {
  all: (conversationId: string) =>
    ["conversations", conversationId, "messages"] as const,
};

export function useConversationMessages(conversationId?: string) {
  return useQuery({
    queryKey: messageKeys.all(conversationId ?? ""),
    queryFn: () => getConversationMessages(conversationId!),
    enabled: Boolean(conversationId),
  });
}
