export type RunStatus =
  | "pending"
  | "running"
  | "waiting_approval"
  | "completed"
  | "failed"
  | "cancelled";

export type RunActivityStatus = "started" | "completed" | "failed";

export interface RecentRun {
  id: string;
  conversation_id: string;
  conversation_title: string;
  status: RunStatus;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  error: string | null;
}

export interface RecentRunActivity {
  id: string;
  run_id: string;
  conversation_id: string;
  conversation_title: string;
  agent: string;
  status: RunActivityStatus;
  occurred_at: string;
}

export interface RunActivityListResponse {
  runs: RecentRun[];
  activities: RecentRunActivity[];
}
