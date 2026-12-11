"use client";

import { useChatRuntime } from "../contexts/chat-runtime-context";

export function WorkspaceTitle() {
  const { conversationTitle } = useChatRuntime();
  const title = conversationTitle || "AgentOS Workspace";

  return (
    <span
      key={title}
      className="min-w-0 truncate text-sm font-medium animate-in fade-in-0 duration-200"
      aria-live="polite"
    >
      {title}
    </span>
  );
}
