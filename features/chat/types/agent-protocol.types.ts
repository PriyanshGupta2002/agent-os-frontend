export type AgentRunStatus =
  | "idle"
  | "starting"
  | "streaming"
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

export interface AgentRunState {
  conversationId: string | null;
  runId: string | null;
  lastEventSeq: number | null;
  status: AgentRunStatus;
  error: string | null;
  cancelRequested: boolean;
  activities: AgentActivity[];
  messages: StreamedAssistantMessage[];
}
