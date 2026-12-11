import assert from "node:assert/strict";
import test from "node:test";

import {
  applyAgentProtocolEvent,
  createInitialAgentRunState,
  parseAgentProtocolFrame,
  startAgentRunState,
} from "./agent-events.ts";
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
