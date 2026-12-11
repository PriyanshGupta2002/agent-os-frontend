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
    (conversationId: string, content: string, baselineCount: number) => {
      const id = crypto.randomUUID();
      setPendingUserMessages((messages) => [
        ...messages,
        { id, conversationId, content, baselineCount },
      ]);
      return id;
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
        return pending.filter((message) => {
          if (message.conversationId !== conversationId) return true;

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
        reconcilePendingUserMessages,
      }}
    >
      {children}
    </ChatRuntimeContext.Provider>
  );
}
