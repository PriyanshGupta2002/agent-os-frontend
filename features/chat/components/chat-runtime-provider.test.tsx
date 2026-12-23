// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ConversationMessage } from "@/features/conversations/types/conversations.types";

vi.mock("../hooks/use-agent-run", () => ({
  useAgentRun: () => ({
    state: {
      conversationId: null,
      runId: null,
      lastEventSeq: null,
      status: "idle",
      error: null,
      cancelRequested: false,
      activities: [],
      approvals: [],
      messages: [],
    },
    selectedConversationId: null,
    selectConversation: vi.fn(),
    start: vi.fn(),
    cancelActiveRun: vi.fn(),
    resolveApproval: vi.fn(),
  }),
}));

import type { ChatRuntimeValue } from "../contexts/chat-runtime-context";
import { useChatRuntime } from "../contexts/chat-runtime-context";
import { ChatRuntimeProvider } from "./chat-runtime-provider";

let captured: ChatRuntimeValue;

function Probe() {
  const runtime = useChatRuntime();
  useEffect(() => {
    captured = runtime;
  });
  return (
    <div>
      {runtime.pendingUserMessages.map((message) => (
        <span key={message.id}>{message.content}</span>
      ))}
    </div>
  );
}

function renderProvider() {
  return render(
    <ChatRuntimeProvider>
      <Probe />
    </ChatRuntimeProvider>,
  );
}

function userMessage(content: string): ConversationMessage {
  return {
    id: `hist-${content}`,
    conversation_id: "c1",
    role: "user",
    content,
    created_at: "2026-01-01T00:00:00Z",
  };
}

beforeEach(() => {
  renderProvider();
});

afterEach(() => {
  cleanup();
});

describe("pending user messages", () => {
  it("rebases a baseline-pending message on first history load instead of dropping it", () => {
    act(() => {
      captured.addPendingUserMessage("c1", "hello", 0, {
        baselinePending: true,
      });
    });
    expect(screen.getByText("hello")).toBeTruthy();

    // First history snapshot already contains one "hello" (sent earlier);
    // the pending copy must survive this pass (baseline rebases to 1).
    act(() => {
      captured.reconcilePendingUserMessages("c1", [userMessage("hello")]);
    });
    expect(screen.getByText("hello")).toBeTruthy();

    // Once history gains the persisted copy of the pending message, drop it.
    act(() => {
      captured.reconcilePendingUserMessages("c1", [
        userMessage("hello"),
        { ...userMessage("hello"), id: "hist-hello-2" },
      ]);
    });
    expect(screen.queryByText("hello")).toBeNull();
  });

  it("drops a normal-baseline message as soon as history contains it", () => {
    act(() => {
      captured.addPendingUserMessage("c1", "hello", 0);
    });
    act(() => {
      captured.reconcilePendingUserMessages("c1", [userMessage("hello")]);
    });
    expect(screen.queryByText("hello")).toBeNull();
  });

  it("retargets pending messages from a provisional thread to the real thread", () => {
    act(() => {
      captured.addPendingUserMessage("temp-1", "first", 0);
    });
    act(() => {
      captured.retargetPendingUserMessages("temp-1", "real-1");
    });
    expect(captured.pendingUserMessages[0].conversationId).toBe("real-1");
    expect(screen.getByText("first")).toBeTruthy();
  });

  it("updates pending message content for an edited retry", () => {
    act(() => {
      captured.addPendingUserMessage("temp-1", "draft", 0);
    });
    const id = captured.pendingUserMessages[0].id;
    act(() => {
      captured.updatePendingUserMessageContent(id, "edited");
    });
    expect(screen.queryByText("draft")).toBeNull();
    expect(screen.getByText("edited")).toBeTruthy();
  });
});
