import { createContext, useContext } from "react";

import type { ConversationMessage } from "@/features/conversations/types/conversations.types";
import type { useAgentRun } from "../hooks/use-agent-run";

export interface PendingUserMessage {
  id: string;
  conversationId: string;
  content: string;
  baselineCount: number;
  // True while the history snapshot used for baselineCount was unavailable;
  // the first reconcile after history loads rebases baselineCount to it.
  baselinePending?: boolean;
}

export interface ChatRuntimeValue {
  run: ReturnType<typeof useAgentRun>;
  conversationTitle: string | null;
  setConversationTitle: (title: string | null) => void;
  pendingUserMessages: PendingUserMessage[];
  addPendingUserMessage: (
    conversationId: string,
    content: string,
    baselineCount: number,
    options?: { baselinePending?: boolean },
  ) => string;
  retargetPendingUserMessages: (
    fromConversationId: string,
    toConversationId: string,
  ) => void;
  updatePendingUserMessageContent: (id: string, content: string) => void;
  reconcilePendingUserMessages: (
    conversationId: string,
    messages: ConversationMessage[],
  ) => void;
}

export const ChatRuntimeContext = createContext<ChatRuntimeValue | null>(null);

export function useChatRuntime() {
  const context = useContext(ChatRuntimeContext);
  if (!context) {
    throw new Error("useChatRuntime must be used within ChatRuntimeProvider.");
  }
  return context;
}
