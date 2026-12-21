import type {
  AgentActivity,
  AgentProtocolEvent,
  AgentRunState,
  AgentRunStatus,
  ApprovalDecision,
  ToolApproval,
  ToolApprovalStatus,
} from "../types/agent-protocol.types";
import type { SseFrame } from "./sse";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((segment) => typeof segment === "string");
}

export function parseAgentProtocolFrame(frame: SseFrame): AgentProtocolEvent {
  let payload: unknown;

  try {
    payload = JSON.parse(frame.data);
  } catch {
    throw new Error("AgentOS sent an invalid JSON event.");
  }

  if (!isRecord(payload)) {
    throw new Error("AgentOS sent an invalid event payload.");
  }

  if (frame.event === "error" || typeof payload.error === "string") {
    const message =
      typeof payload.message === "string"
        ? payload.message
        : typeof payload.error === "string"
          ? payload.error
          : "The AgentOS event stream reported an error.";
    throw new Error(message);
  }

  const params = payload.params;
  if (
    payload.type !== "event" ||
    typeof payload.method !== "string" ||
    !isRecord(params) ||
    !isStringArray(params.namespace) ||
    !isRecord(params.data)
  ) {
    throw new Error("AgentOS sent an unsupported protocol event.");
  }

  const event: AgentProtocolEvent = {
    type: "event",
    method: payload.method,
    params: {
      namespace: params.namespace,
      data: params.data,
    },
  };

  if (typeof payload.eventId === "string") event.eventId = payload.eventId;
  if (typeof payload.event_id === "string") event.event_id = payload.event_id;
  if (typeof payload.seq === "number") event.seq = payload.seq;
  if (typeof params.timestamp === "number") {
    event.params.timestamp = params.timestamp;
  }

  return event;
}

export function getProtocolEventIdentity(
  event: AgentProtocolEvent,
  frame: SseFrame,
): string | undefined {
  if (typeof event.seq === "number") return `seq:${event.seq}`;

  const eventId = event.eventId ?? event.event_id;
  if (eventId) return `event:${eventId}`;
  if (frame.id) return `sse:${frame.id}`;
  return undefined;
}

export function shouldApplyProtocolEvent(
  event: AgentProtocolEvent,
  frame: SseFrame,
  lastEventSeq: number | null,
  seenEvents: Set<string>,
): boolean {
  const identity = getProtocolEventIdentity(event, frame);
  if (identity && seenEvents.has(identity)) return false;
  if (
    typeof event.seq === "number" &&
    lastEventSeq !== null &&
    event.seq <= lastEventSeq
  ) {
    if (identity) seenEvents.add(identity);
    return false;
  }
  if (identity) seenEvents.add(identity);
  return true;
}

interface AgentEventResult {
  state: AgentRunState;
  activeMessageId: string | null;
  terminalStatus: Extract<
    AgentRunStatus,
    "completed" | "failed" | "interrupted"
  > | null;
}

export function createInitialAgentRunState(
  conversationId: string | null = null,
): AgentRunState {
  return {
    conversationId,
    runId: null,
    lastEventSeq: null,
    status: "idle",
    error: null,
    cancelRequested: false,
    activities: [],
    approvals: [],
    messages: [],
  };
}

export function startAgentRunState(
  state: AgentRunState,
  conversationId: string,
): AgentRunState {
  return {
    ...state,
    conversationId,
    runId: null,
    lastEventSeq: null,
    status: "starting",
    error: null,
    cancelRequested: false,
    activities: [],
    approvals: [],
    messages: [],
  };
}

function messageContent(blocks: Record<number, string>): string {
  return Object.keys(blocks)
    .map(Number)
    .sort((left, right) => left - right)
    .map((index) => blocks[index] ?? "")
    .join("");
}

function updateMessage(
  state: AgentRunState,
  messageId: string,
  runId: string,
  update: (blocks: Record<number, string>) => Record<number, string>,
): AgentRunState {
  const existing = state.messages.find((message) => message.id === messageId);
  const blocks = update(existing?.blocks ?? {});
  const message = {
    id: messageId,
    runId,
    role: "assistant" as const,
    blocks,
    content: messageContent(blocks),
  };

  return {
    ...state,
    messages: existing
      ? state.messages.map((item) => (item.id === messageId ? message : item))
      : [...state.messages, message],
  };
}

function ensureMessage(
  state: AgentRunState,
  messageId: string,
  runId: string,
): AgentRunState {
  if (state.messages.some((message) => message.id === messageId)) return state;

  return {
    ...state,
    messages: [
      ...state.messages,
      {
        id: messageId,
        runId,
        role: "assistant",
        blocks: {},
        content: "",
      },
    ],
  };
}

function getActivityStatus(
  state: AgentRunState,
  event: AgentProtocolEvent,
): AgentRunState {
  const data = event.params.data;
  const status = data.event;
  if (typeof status !== "string") return state;

  const id = event.params.namespace.join("/");
  const activity: AgentActivity = {
    id,
    name:
      typeof data.graphName === "string"
        ? data.graphName
        : event.params.namespace.at(-1) ?? id,
    status,
  };

  return {
    ...state,
    activities: state.activities.some((item) => item.id === id)
      ? state.activities.map((item) => (item.id === id ? activity : item))
      : [...state.activities, activity],
  };
}

const APPROVAL_EVENT_STATUS: Record<string, ToolApprovalStatus> = {
  approval_required: "pending",
  approval_resolved: "approved",
  approval_answered: "answered",
  approval_rejected: "rejected",
  approval_expired: "expired",
  approval_cancelled: "cancelled",
};

const APPROVAL_STATUSES: ToolApprovalStatus[] = [
  "pending",
  "approved",
  "rejected",
  "answered",
  "expired",
  "failed",
  "cancelled",
];

const APPROVAL_DECISIONS: ApprovalDecision[] = [
  "approve",
  "reject",
  "respond",
];

function isApprovalEventType(type: unknown): type is string {
  return (
    typeof type === "string" && Object.hasOwn(APPROVAL_EVENT_STATUS, type)
  );
}

function parseAllowedDecisions(value: unknown): ApprovalDecision[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is ApprovalDecision =>
      typeof item === "string" &&
      APPROVAL_DECISIONS.includes(item as ApprovalDecision),
  );
}

function parseApprovalStatus(value: unknown): ToolApprovalStatus | null {
  return typeof value === "string" &&
    APPROVAL_STATUSES.includes(value as ToolApprovalStatus)
    ? (value as ToolApprovalStatus)
    : null;
}

function applyApprovalEvent(
  state: AgentRunState,
  data: Record<string, unknown>,
  runId: string,
): AgentRunState {
  if (typeof data.run_id === "string" && data.run_id !== runId) return state;
  if (typeof data.approval_id !== "string") return state;

  const id = data.approval_id;

  if (data.type === "approval_required") {
    if (typeof data.tool_name !== "string") return state;
    const approval: ToolApproval = {
      id,
      runId: typeof data.run_id === "string" ? data.run_id : runId,
      conversationId:
        typeof data.conversation_id === "string" ? data.conversation_id : "",
      provider: typeof data.provider === "string" ? data.provider : "unknown",
      integrationName:
        typeof data.integration_name === "string"
          ? data.integration_name
          : null,
      toolName: data.tool_name,
      summary: typeof data.summary === "string" ? data.summary : "",
      arguments: isRecord(data.arguments) ? data.arguments : {},
      allowedDecisions: parseAllowedDecisions(data.allowed_decisions),
      status: "pending",
    };
    const exists = state.approvals.some((item) => item.id === id);
    return {
      ...state,
      approvals: exists
        ? state.approvals.map((item) => (item.id === id ? approval : item))
        : [...state.approvals, approval],
    };
  }

  const status =
    parseApprovalStatus(data.status) ??
    (typeof data.type === "string" ? APPROVAL_EVENT_STATUS[data.type] : undefined);
  if (!status) return state;

  const approvals = state.approvals.map((item) =>
    item.id === id ? { ...item, status } : item,
  );
  const hasPending = approvals.some((item) => item.status === "pending");

  return {
    ...state,
    approvals,
    status:
      state.status === "waiting_approval" && !hasPending
        ? "streaming"
        : state.status,
  };
}

function applyActivityEvent(
  state: AgentRunState,
  event: AgentProtocolEvent,
  runId: string,
): AgentRunState {
  const data = event.params.data;
  if (typeof data.run_id === "string" && data.run_id !== runId) return state;

  if (isApprovalEventType(data.type)) {
    return applyApprovalEvent(state, data, runId);
  }

  const type = data.type;
  const timestamp = event.params.timestamp;

  if (type === "activity_end") {
    const status =
      data.status === "completed"
        ? "completed"
        : data.status === "failed"
          ? "failed"
          : "interrupted";
    return {
      ...state,
      activities: state.activities.map((activity) =>
        activity.status === "running" || activity.status === "started"
          ? { ...activity, status }
          : activity,
      ),
    };
  }

  if (type === "thinking" || type === "response_start") {
    const id = type === "thinking" ? "thinking" : "response";
    const status =
      typeof data.status === "string" ? data.status : "running";
    const activity: AgentActivity = {
      id,
      name: type === "thinking" ? "Understanding your request" : "Preparing response",
      type: type === "thinking" ? "thinking" : "response",
      status,
      ...(timestamp === undefined ? {} : { timestamp }),
    };
    const activities =
      type === "response_start"
        ? state.activities.map((item) =>
            item.id === "thinking" && item.status === "running"
              ? { ...item, status: "completed" }
              : item,
          )
        : state.activities;

    return {
      ...state,
      activities: activities.some((item) => item.id === id)
        ? activities.map((item) => (item.id === id ? activity : item))
        : [...activities, activity],
    };
  }

  if (type !== "tool_start" && type !== "tool_end" && type !== "tool_error") {
    return state;
  }

  if (
    typeof data.tool_call_id !== "string" ||
    typeof data.tool_name !== "string"
  ) {
    return state;
  }

  const toolCallId = data.tool_call_id;
  const id = `tool:${toolCallId}`;
  const toolStatus =
    type === "tool_start"
      ? "running"
      : type === "tool_end"
        ? "completed"
        : "failed";
  const activity: AgentActivity = {
    id,
    name: data.tool_name,
    type: "tool",
    toolCallId,
    status: toolStatus,
    ...(typeof data.provider === "string" ? { provider: data.provider } : {}),
    ...(timestamp === undefined ? {} : { timestamp }),
  };
  const activities = state.activities.map((item) =>
    item.id === "thinking" && item.status === "running"
      ? { ...item, status: "completed" }
      : item,
  );

  return {
    ...state,
    activities: activities.some((item) => item.id === id)
      ? activities.map((item) => (item.id === id ? activity : item))
      : [...activities, activity],
  };
}

export function applyAgentProtocolEvent(
  state: AgentRunState,
  event: AgentProtocolEvent,
  runId: string,
  activeMessageId: string | null,
): AgentEventResult {
  const data = event.params.data;

  if (event.method === "activity" && event.params.namespace.length === 0) {
    return {
      state: applyActivityEvent(state, event, runId),
      activeMessageId,
      terminalStatus: null,
    };
  }

  if (event.method === "lifecycle") {
    if (event.params.namespace.length > 0) {
      return {
        state: getActivityStatus(state, event),
        activeMessageId,
        terminalStatus: null,
      };
    }

    if (data.event === "started") {
      return {
        state: { ...state, status: "streaming" },
        activeMessageId,
        terminalStatus: null,
      };
    }

    if (data.event === "waiting_approval") {
      return {
        state: { ...state, status: "waiting_approval" },
        activeMessageId,
        terminalStatus: null,
      };
    }

    if (
      data.event === "completed" ||
      data.event === "failed" ||
      data.event === "interrupted"
    ) {
      const status = data.event;
      const activityStatus =
        status === "completed"
          ? "completed"
          : status === "failed"
            ? "failed"
            : "interrupted";
      return {
        state: {
          ...state,
          status,
          activities: state.activities.map((activity) =>
            activity.status === "running" || activity.status === "started"
              ? { ...activity, status: activityStatus }
              : activity,
          ),
          cancelRequested: false,
          error:
            status === "failed"
              ? typeof data.error === "string"
                ? data.error
                : "The agent run failed."
              : null,
        },
        activeMessageId,
        terminalStatus: status,
      };
    }

    return { state, activeMessageId, terminalStatus: null };
  }

  if (event.method !== "messages" || event.params.namespace.length > 0) {
    return { state, activeMessageId, terminalStatus: null };
  }

  if (data.event === "message-start") {
    if (data.role !== "ai" && data.role !== "assistant") {
      return { state, activeMessageId, terminalStatus: null };
    }

    const messageId =
      typeof data.id === "string" && data.id.length > 0
        ? data.id
        : `${runId}:assistant`;

    return {
      state: ensureMessage(state, messageId, runId),
      activeMessageId: messageId,
      terminalStatus: null,
    };
  }

  if (data.event === "message-finish") {
    return { state, activeMessageId: null, terminalStatus: null };
  }

  const messageId = activeMessageId ?? `${runId}:assistant`;
  const index =
    typeof data.index === "number" && Number.isInteger(data.index)
      ? data.index
      : 0;

  if (data.event === "content-block-start") {
    const content = data.content;
    const text =
      isRecord(content) && typeof content.text === "string"
        ? content.text
        : "";
    return {
      state: updateMessage(state, messageId, runId, (blocks) => ({
        ...blocks,
        [index]: blocks[index] ?? text,
      })),
      activeMessageId: messageId,
      terminalStatus: null,
    };
  }

  if (data.event === "content-block-delta") {
    const delta = data.delta;
    if (
      !isRecord(delta) ||
      delta.type !== "text-delta" ||
      typeof delta.text !== "string"
    ) {
      return { state, activeMessageId: messageId, terminalStatus: null };
    }

    return {
      state: updateMessage(state, messageId, runId, (blocks) => ({
        ...blocks,
        [index]: `${blocks[index] ?? ""}${delta.text}`,
      })),
      activeMessageId: messageId,
      terminalStatus: null,
    };
  }

  if (data.event === "content-block-finish") {
    const content = data.content;
    if (!isRecord(content) || typeof content.text !== "string") {
      return { state, activeMessageId: messageId, terminalStatus: null };
    }
    const text = content.text;

    return {
      state: updateMessage(state, messageId, runId, (blocks) => ({
        ...blocks,
        [index]: text,
      })),
      activeMessageId: messageId,
      terminalStatus: null,
    };
  }

  return { state, activeMessageId: messageId, terminalStatus: null };
}
