import assert from "node:assert/strict";
import test from "node:test";

import {
  applyAgentProtocolEvent,
  createInitialAgentRunState,
  parseAgentProtocolFrame,
  shouldApplyProtocolEvent,
  startAgentRunState,
} from "./agent-events.ts";
import {
  getConversationRunState,
  getLatestConversationRun,
  updateConversationRunState,
} from "./agent-run-state.ts";
import {
  formatActivityHistoryLabel,
  getCurrentActivityStatus,
} from "../components/agent-activity-status.ts";

function frame(method, data, timestamp = 1234) {
  return {
    data: JSON.stringify({
      type: "event",
      method,
      params: { namespace: [], timestamp, data },
    }),
  };
}

function applyActivity(state, type, data, runId = "run-1") {
  const event = parseAgentProtocolFrame(
    frame("activity", { type, run_id: runId, ...data }),
  );
  return applyAgentProtocolEvent(state, event, runId, null).state;
}

test("parses tool start, success, and failure events without exposing event inputs", () => {
  let state = createInitialAgentRunState("conversation-1");
  state = applyActivity(state, "tool_start", {
    tool_call_id: "call-1",
    tool_name: "search_repositories",
    provider: "github",
    status: "running",
    arguments: { access_token: "do-not-render" },
  });
  state = applyActivity(state, "tool_end", {
    tool_call_id: "call-1",
    tool_name: "search_repositories",
    provider: "github",
    status: "completed",
  });
  state = applyActivity(state, "tool_start", {
    tool_call_id: "call-2",
    tool_name: "get_file_contents",
    status: "running",
  });
  state = applyActivity(state, "tool_error", {
    tool_call_id: "call-2",
    tool_name: "get_file_contents",
    status: "failed",
  });

  assert.deepEqual(
    state.activities.map(({ name, status }) => ({ name, status })),
    [
      { name: "search_repositories", status: "completed" },
      { name: "get_file_contents", status: "failed" },
    ],
  );
  assert.equal(state.activities[0].provider, "github");
  assert.equal(JSON.stringify(state.activities).includes("do-not-render"), false);
});

test("keeps parallel tool executions correlated by tool call id", () => {
  let state = createInitialAgentRunState("conversation-1");
  state = applyActivity(state, "tool_start", {
    tool_call_id: "left",
    tool_name: "left_tool",
    status: "running",
  });
  state = applyActivity(state, "tool_start", {
    tool_call_id: "right",
    tool_name: "right_tool",
    status: "running",
  });
  state = applyActivity(state, "tool_end", {
    tool_call_id: "right",
    tool_name: "right_tool",
    status: "completed",
  });

  assert.deepEqual(
    state.activities.map(({ toolCallId, status }) => ({ toolCallId, status })),
    [
      { toolCallId: "left", status: "running" },
      { toolCallId: "right", status: "completed" },
    ],
  );
});

test("ignores activity from another run and resets activity for a new run", () => {
  let state = createInitialAgentRunState("conversation-1");
  state = applyActivity(state, "tool_start", {
    tool_call_id: "call-1",
    tool_name: "first_tool",
    status: "running",
  });

  const foreignEvent = parseAgentProtocolFrame(
    frame("activity", {
      type: "tool_start",
      run_id: "run-other",
      tool_call_id: "call-other",
      tool_name: "foreign_tool",
      status: "running",
    }),
  );
  state = applyAgentProtocolEvent(state, foreignEvent, "run-1", null).state;
  assert.equal(state.activities.length, 1);

  const nextRun = startAgentRunState(state, "conversation-2");
  assert.equal(nextRun.activities.length, 0);
  assert.equal(nextRun.conversationId, "conversation-2");
  assert.equal(nextRun.status, "starting");
});

test("retains assistant token streaming and terminal lifecycle behavior", () => {
  let state = createInitialAgentRunState("conversation-1");
  let activeMessageId = null;
  for (const data of [
    { event: "message-start", role: "ai", id: "assistant-1" },
    {
      event: "content-block-delta",
      index: 0,
      delta: { type: "text-delta", text: "Hello " },
    },
    {
      event: "content-block-delta",
      index: 0,
      delta: { type: "text-delta", text: "AgentOS" },
    },
  ]) {
    const event = parseAgentProtocolFrame(frame("messages", data));
    const result = applyAgentProtocolEvent(
      state,
      event,
      "run-1",
      activeMessageId,
    );
    state = result.state;
    activeMessageId = result.activeMessageId;
  }

  const terminalEvent = parseAgentProtocolFrame(
    frame("lifecycle", { event: "completed" }),
  );
  const terminal = applyAgentProtocolEvent(
    state,
    terminalEvent,
    "run-1",
    activeMessageId,
  );

  assert.equal(terminal.state.messages[0].content, "Hello AgentOS");
  assert.equal(terminal.state.status, "completed");
  assert.equal(terminal.terminalStatus, "completed");
});

test("formats live tool activity and run terminal states compactly", () => {
  assert.equal(
    getCurrentActivityStatus(
      [
        {
          id: "thinking-1",
          name: "thinking",
          type: "thinking",
          status: "running",
        },
      ],
      "streaming",
      false,
    ),
    "Thinking...",
  );
  assert.equal(
    getCurrentActivityStatus(
      [
        {
          id: "tool:github-1",
          name: "search_repositories",
          type: "tool",
          provider: "github",
          status: "running",
        },
      ],
      "streaming",
      false,
    ),
    "Searching repositories...",
  );
  assert.equal(
    getCurrentActivityStatus(
      [
        {
          id: "tool:github-2",
          name: "get_me",
          type: "tool",
          provider: "github",
          status: "running",
        },
      ],
      "streaming",
      false,
    ),
    "Checking GitHub account...",
  );
  assert.equal(
    getCurrentActivityStatus(
      [
        {
          id: "tool:mcp-1",
          name: "echo",
          type: "tool",
          provider: "echo_provider",
          status: "running",
        },
      ],
      "streaming",
      false,
    ),
    "Running MCP Echo...",
  );
  assert.equal(
    formatActivityHistoryLabel({
      id: "tool:mcp-1",
      name: "echo",
      type: "tool",
      provider: "echo_provider",
      status: "completed",
    }),
    "Custom MCP · echo",
  );
  assert.equal(
    getCurrentActivityStatus(
      [
        { id: "one", name: "first", type: "tool", status: "completed" },
        { id: "two", name: "second", type: "tool", status: "failed" },
      ],
      "completed",
      false,
    ),
    "Completed · 2 tools",
  );
  assert.equal(getCurrentActivityStatus([], "failed", false), "Failed");
  assert.equal(getCurrentActivityStatus([], "starting", false), "Thinking...");
  assert.equal(getCurrentActivityStatus([], "streaming", false), "Thinking...");
  assert.equal(
    getCurrentActivityStatus([], "completed", false),
    "Completed · 0 tools",
  );
});

test("switching conversations preserves each run state without mixing messages", () => {
  let states = {};
  states = updateConversationRunState(
    states,
    "chat-a",
    createInitialAgentRunState("chat-a"),
    (state) => ({
      ...state,
      runId: "run-a",
      status: "streaming",
      messages: [
        {
          id: "partial-a",
          runId: "run-a",
          role: "assistant",
          blocks: { 0: "Partial response" },
          content: "Partial response",
        },
      ],
    }),
  );
  states = updateConversationRunState(
    states,
    "chat-b",
    createInitialAgentRunState("chat-b"),
    (state) => ({
      ...state,
      runId: "run-b",
      status: "completed",
    }),
  );

  assert.equal(getConversationRunState(states, "chat-b").messages.length, 0);
  assert.equal(
    getConversationRunState(states, "chat-a").messages[0].content,
    "Partial response",
  );
  assert.equal(getConversationRunState(states, "chat-a").runId, "run-a");
});

test("recovers the latest conversation run and its completed activity state", () => {
  const runs = [
    {
      id: "run-b",
      conversation_id: "chat-b",
      conversation_title: "B",
      status: "running",
      created_at: "2025-01-03T00:00:00.000Z",
      started_at: null,
      finished_at: null,
      error: null,
    },
    {
      id: "run-a-old",
      conversation_id: "chat-a",
      conversation_title: "A",
      status: "completed",
      created_at: "2025-01-01T00:00:00.000Z",
      started_at: null,
      finished_at: null,
      error: null,
    },
    {
      id: "run-a",
      conversation_id: "chat-a",
      conversation_title: "A",
      status: "completed",
      created_at: "2025-01-02T00:00:00.000Z",
      started_at: null,
      finished_at: null,
      error: null,
    },
  ];
  assert.equal(getLatestConversationRun(runs, "chat-a")?.id, "run-a");

  let state = createInitialAgentRunState("chat-a");
  let activeMessageId = null;
  for (const [method, data] of [
    ["activity", { type: "tool_start", run_id: "run-a", tool_call_id: "call-a", tool_name: "search" }],
    ["activity", { type: "tool_end", run_id: "run-a", tool_call_id: "call-a", tool_name: "search" }],
    ["messages", { event: "message-start", role: "assistant", id: "answer-a" }],
    ["messages", { event: "content-block-delta", index: 0, delta: { type: "text-delta", text: "Final answer" } }],
    ["lifecycle", { event: "completed" }],
  ]) {
    const result = applyAgentProtocolEvent(
      state,
      parseAgentProtocolFrame(frame(method, data)),
      "run-a",
      activeMessageId,
    );
    state = result.state;
    activeMessageId = result.activeMessageId;
  }

  assert.equal(state.messages[0].content, "Final answer");
  assert.equal(state.activities[0].status, "completed");
  assert.equal(state.status, "completed");
});

test("replayed SSE events are deduplicated by sequence or event ID", () => {
  const seenEvents = new Set();
  const eventFrame = {
    id: "event-1",
    data: JSON.stringify({
      type: "event",
      eventId: "event-1",
      seq: 4,
      method: "messages",
      params: { namespace: [], data: { event: "content-block-delta" } },
    }),
  };
  const event = parseAgentProtocolFrame(eventFrame);

  assert.equal(shouldApplyProtocolEvent(event, eventFrame, null, seenEvents), true);
  assert.equal(shouldApplyProtocolEvent(event, eventFrame, 4, seenEvents), false);

  const earlier = parseAgentProtocolFrame({
    ...eventFrame,
    id: "event-0",
    data: JSON.stringify({
      ...JSON.parse(eventFrame.data),
      eventId: "event-0",
      seq: 3,
    }),
  });
  assert.equal(
    shouldApplyProtocolEvent(earlier, { ...eventFrame, id: "event-0" }, 4, seenEvents),
    false,
  );
});

test("failed and interrupted event replays restore their terminal states", () => {
  for (const [event, expected] of [
    ["failed", "failed"],
    ["interrupted", "interrupted"],
  ]) {
    const state = createInitialAgentRunState("chat-a");
    const result = applyAgentProtocolEvent(
      state,
      parseAgentProtocolFrame(
        frame("lifecycle", {
          event,
          ...(event === "failed" ? { error: "Tool failed" } : {}),
        }),
      ),
      "run-a",
      null,
    );
    assert.equal(result.state.status, expected);
    if (expected === "failed") assert.equal(result.state.error, "Tool failed");
  }
});

test("tracks approval requests through waiting and resolution", () => {
  let state = createInitialAgentRunState("conversation-1");
  state = { ...state, runId: "run-1", status: "streaming" };

  state = applyActivity(state, "approval_required", {
    approval_id: "approval-1",
    conversation_id: "conversation-1",
    provider: "github",
    integration_name: "Work GitHub",
    tool_name: "create_issue",
    summary: "Create a GitHub issue",
    arguments: { title: "Bug" },
    allowed_decisions: ["approve", "reject", "respond"],
    status: "pending",
  });
  assert.equal(state.approvals.length, 1);
  assert.deepEqual(state.approvals[0], {
    id: "approval-1",
    runId: "run-1",
    conversationId: "conversation-1",
    provider: "github",
    integrationName: "Work GitHub",
    toolName: "create_issue",
    summary: "Create a GitHub issue",
    arguments: { title: "Bug" },
    allowedDecisions: ["approve", "reject", "respond"],
    status: "pending",
  });

  const lifecycle = parseAgentProtocolFrame(
    frame("lifecycle", { event: "waiting_approval", run_id: "run-1" }),
  );
  const waitingResult = applyAgentProtocolEvent(
    state,
    lifecycle,
    "run-1",
    null,
  );
  assert.equal(waitingResult.state.status, "waiting_approval");
  assert.equal(waitingResult.terminalStatus, null);
  state = waitingResult.state;

  state = applyActivity(state, "approval_answered", {
    approval_id: "approval-1",
    conversation_id: "conversation-1",
    status: "answered",
  });
  assert.equal(state.approvals[0].status, "answered");
  assert.equal(state.status, "streaming");
});

test("keeps the run waiting until every pending approval is resolved", () => {
  let state = createInitialAgentRunState("conversation-1");
  state = { ...state, runId: "run-1", status: "waiting_approval" };
  state = applyActivity(state, "approval_required", {
    approval_id: "approval-1",
    conversation_id: "conversation-1",
    provider: "github",
    tool_name: "create_issue",
    allowed_decisions: ["approve", "reject"],
    status: "pending",
  });
  state = applyActivity(state, "approval_required", {
    approval_id: "approval-2",
    conversation_id: "conversation-1",
    provider: "github",
    tool_name: "update_issue",
    allowed_decisions: ["approve", "reject"],
    status: "pending",
  });

  state = applyActivity(state, "approval_resolved", {
    approval_id: "approval-1",
    conversation_id: "conversation-1",
    status: "approved",
  });
  assert.equal(state.status, "waiting_approval");

  state = applyActivity(state, "approval_rejected", {
    approval_id: "approval-2",
    conversation_id: "conversation-1",
    status: "rejected",
  });
  assert.equal(state.status, "streaming");
  assert.deepEqual(
    state.approvals.map((approval) => approval.status),
    ["approved", "rejected"],
  );
});

test("ignores malformed approval events and ignores stale run approvals", () => {
  let state = createInitialAgentRunState("conversation-1");
  state = { ...state, runId: "run-1" };
  state = applyActivity(state, "approval_required", {
    approval_id: "approval-1",
    conversation_id: "conversation-1",
    provider: "github",
    tool_name: "create_issue",
    allowed_decisions: ["approve", "unknown"],
    status: "pending",
  });
  state = applyActivity(state, "approval_required", {
    approval_id: "approval-2",
    conversation_id: "conversation-1",
    provider: "github",
    status: "pending",
  });
  state = applyActivity(state, "approval_resolved", {
    approval_id: "approval-1",
    conversation_id: "conversation-1",
    status: "approved",
  });

  assert.equal(state.approvals.length, 1);
  assert.deepEqual(state.approvals[0].allowedDecisions, ["approve"]);
  assert.equal(state.approvals[0].status, "approved");

  const staleEvent = parseAgentProtocolFrame(
    frame("activity", {
      type: "approval_required",
      run_id: "run-other",
      approval_id: "approval-stale",
      conversation_id: "conversation-1",
      provider: "github",
      tool_name: "push_files",
      allowed_decisions: ["approve"],
      status: "pending",
    }),
  );
  const stale = applyAgentProtocolEvent(
    state,
    staleEvent,
    "run-1",
    null,
  ).state;
  assert.equal(stale.approvals.length, 1);
});

test("reports waiting approval as a non-terminal live activity state", () => {
  assert.equal(
    getCurrentActivityStatus([], "waiting_approval", false),
    "Waiting for your approval...",
  );
});
