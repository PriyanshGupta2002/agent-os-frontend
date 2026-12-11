import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  getConversations,
  createConversation,
  getConversation,
  updateConversation,
  deleteConversation,
} from "../api/conversations.api";

import type {
  Conversation,
  ConversationCreate,
  ConversationUpdate,
} from "../types/conversations.types";

export const conversationKeys = {
  all: ["conversations"] as const,
  detail: (id: string) => ["conversations", id] as const,
};

export function useConversations() {
  return useQuery({
    queryKey: conversationKeys.all,
    queryFn: getConversations,
  });
}

export function useConversation(id: string) {
  const queryClient = useQueryClient();

  return useQuery({
    queryKey: conversationKeys.detail(id),
    queryFn: () => getConversation(id),
    enabled: Boolean(id),
    initialData: () =>
      queryClient
        .getQueryData<Conversation[]>(conversationKeys.all)
        ?.find((conversation) => conversation.id === id),
  });
}

export function useCreateConversation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: ConversationCreate) => createConversation(data),

    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: conversationKeys.all,
      });
    },
  });
}

export function useUpdateConversation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: ConversationUpdate }) =>
      updateConversation(id, data),

    onSuccess: (conversation) => {
      queryClient.invalidateQueries({
        queryKey: conversationKeys.all,
      });

      queryClient.invalidateQueries({
        queryKey: conversationKeys.detail(conversation.id),
      });
    },
  });
}

export function useDeleteConversation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => deleteConversation(id),

    onSuccess: (_, id) => {
      queryClient.invalidateQueries({
        queryKey: conversationKeys.all,
      });

      queryClient.removeQueries({
        queryKey: conversationKeys.detail(id),
      });
    },
  });
}
