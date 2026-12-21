export type AgentRunStatus =
  | "idle"
  | "starting"
  | "streaming"
  | "waiting_approval"
  | "completed"
  | "failed"
  | "interrupted";

export interface AgentProtocolEvent {
  type: "event";
  eventId?: string;
  event_id?: string;
  seq?: number;
  method: string;
  params: {
    namespace: string[];
    timestamp?: number;
    data: Record<string, unknown>;
  };
}

export interface StreamedAssistantMessage {
  id: string;
  role: "assistant";
  content: string;
  blocks: Record<number, string>;
  runId: string;
}

export interface AgentActivity {
  id: string;
  name: string;
  status: string;
  type?: "subagent" | "thinking" | "tool" | "response";
  toolCallId?: string;
  provider?: string;
  timestamp?: number;
}

export type ApprovalDecision = "approve" | "reject" | "respond";

export type ToolApprovalStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "answered"
  | "expired"
  | "failed"
  | "cancelled";

export interface ToolApproval {
  id: string;
  runId: string;
  conversationId: string;
  provider: string;
  integrationName: string | null;
  toolName: string;
  summary: string;
  arguments: Record<string, unknown>;
  allowedDecisions: ApprovalDecision[];
  status: ToolApprovalStatus;
}

export interface AgentRunState {
  conversationId: string | null;
  runId: string | null;
  lastEventSeq: number | null;
  status: AgentRunStatus;
  error: string | null;
  cancelRequested: boolean;
  activities: AgentActivity[];
  approvals: ToolApproval[];
  messages: StreamedAssistantMessage[];
}
