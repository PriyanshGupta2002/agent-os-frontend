"use client";

import {
  useCallback,
  useState,
  type ReactNode,
} from "react";

import {
  ChatRuntimeContext,
  type PendingUserMessage,
} from "../contexts/chat-runtime-context";
import type { ConversationMessage } from "@/features/conversations/types/conversations.types";
import { useAgentRun } from "../hooks/use-agent-run";

export function ChatRuntimeProvider({ children }: { children: ReactNode }) {
  const run = useAgentRun();
  const [pendingUserMessages, setPendingUserMessages] = useState<
    PendingUserMessage[]
  >([]);
  const [conversationTitle, setConversationTitle] = useState<string | null>(
    null,
  );

  const addPendingUserMessage = useCallback(
    (
      conversationId: string,
      content: string,
      baselineCount: number,
      options?: { baselinePending?: boolean },
    ) => {
      const id = crypto.randomUUID();
      setPendingUserMessages((messages) => [
        ...messages,
        {
          id,
          conversationId,
          content,
          baselineCount,
          baselinePending: options?.baselinePending ?? false,
        },
      ]);
      return id;
    },
    [],
  );

  const retargetPendingUserMessages = useCallback(
    (fromConversationId: string, toConversationId: string) => {
      setPendingUserMessages((messages) =>
        messages.map((message) =>
          message.conversationId === fromConversationId
            ? { ...message, conversationId: toConversationId }
            : message,
        ),
      );
    },
    [],
  );

  const updatePendingUserMessageContent = useCallback(
    (id: string, content: string) => {
      setPendingUserMessages((messages) =>
        messages.map((message) =>
          message.id === id ? { ...message, content } : message,
        ),
      );
    },
    [],
  );

  const reconcilePendingUserMessages = useCallback(
    (conversationId: string, messages: ConversationMessage[]) => {
      const historyCounts = new Map<string, number>();
      for (const message of messages) {
        if (message.role === "user") {
          historyCounts.set(
            message.content,
            (historyCounts.get(message.content) ?? 0) + 1,
          );
        }
      }

      setPendingUserMessages((pending) => {
        const matchedByBaseline = new Map<string, number>();
        return pending
          .map((message) => {
            if (
              message.conversationId !== conversationId ||
              !message.baselinePending
            ) {
              return message;
            }
            return {
              ...message,
              baselinePending: false,
              baselineCount: historyCounts.get(message.content) ?? 0,
            };
          })
          .filter((message) => {
            if (message.conversationId !== conversationId) return true;
            // Just-rebased messages have baselineCount == this snapshot's
            // count, so the check below keeps them for this pass.

            const groupKey = `${message.content}\0${message.baselineCount}`;
          const matched = matchedByBaseline.get(groupKey) ?? 0;
          const historyCount = historyCounts.get(message.content) ?? 0;
          if (historyCount <= message.baselineCount + matched) return true;

          matchedByBaseline.set(groupKey, matched + 1);
          return false;
        });
      });
    },
    [],
  );

  return (
    <ChatRuntimeContext.Provider
      value={{
        run,
        conversationTitle,
        setConversationTitle,
        pendingUserMessages,
        addPendingUserMessage,
        retargetPendingUserMessages,
        updatePendingUserMessageContent,
        reconcilePendingUserMessages,
      }}
    >
      {children}
    </ChatRuntimeContext.Provider>
  );
}
