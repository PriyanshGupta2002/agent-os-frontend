"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { getFeedback, submitFeedback } from "@/features/feedback/api/feedback.api";
import type { FeedbackAction, FeedbackResponse } from "@/features/feedback/types/feedback.types";

export const feedbackKeys = {
  detail: (messageId: string) => ["feedback", messageId] as const,
};

export function useFeedback(messageId?: string) {
  return useQuery({
    queryKey: feedbackKeys.detail(messageId ?? ""),
    queryFn: () => getFeedback(messageId!),
    enabled: Boolean(messageId),
  });
}

export function useSubmitFeedback(messageId?: string) {
  const queryClient = useQueryClient();
  const key = feedbackKeys.detail(messageId ?? "");

  return useMutation({
    mutationFn: (data: { action: FeedbackAction; comment?: string | null }) =>
      submitFeedback(messageId!, data),

    onMutate: async (data) => {
      await queryClient.cancelQueries({ queryKey: key });

      const previous = queryClient.getQueryData<FeedbackResponse | null>(key);

      const optimistic: FeedbackResponse = {
        id: `temp-${Date.now()}`,
        user_id: "",
        conversation_id: "",
        message_id: messageId ?? "",
        action: data.action,
        comment: data.comment ?? null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      queryClient.setQueryData<FeedbackResponse | null>(key, optimistic);

      return { previous };
    },

    onError: (_error, _variables, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData<FeedbackResponse | null>(key, context.previous);
      }
    },

    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: key });
    },
  });
}
