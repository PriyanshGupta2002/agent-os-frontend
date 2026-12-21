import type {
  RecentRun,
  RecentRunActivity,
  RunActivityListResponse,
} from "../types/runs.types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isRecentRun(value: unknown): value is RecentRun {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.conversation_id === "string" &&
    typeof value.conversation_title === "string" &&
    [
      "pending",
      "running",
      "waiting_approval",
      "completed",
      "failed",
      "cancelled",
    ].includes(
      String(value.status),
    ) &&
    typeof value.created_at === "string" &&
    (typeof value.started_at === "string" || value.started_at === null) &&
    (typeof value.finished_at === "string" || value.finished_at === null) &&
    (typeof value.error === "string" || value.error === null)
  );
}

function isRecentRunActivity(value: unknown): value is RecentRunActivity {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.run_id === "string" &&
    typeof value.conversation_id === "string" &&
    typeof value.conversation_title === "string" &&
    typeof value.agent === "string" &&
    ["started", "completed", "failed"].includes(String(value.status)) &&
    typeof value.occurred_at === "string"
  );
}

export async function getRecentRuns(limit: number): Promise<RunActivityListResponse> {
  const response = await fetch(`/api/runs?limit=${limit}`, {
    credentials: "include",
    cache: "no-store",
  });

  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null);
    const detail =
      typeof payload === "object" &&
      payload !== null &&
      "detail" in payload &&
      typeof payload.detail === "string"
        ? payload.detail
        : "Could not load runs and activity.";
    throw new Error(detail);
  }

  const payload: unknown = await response.json();
  if (
    !isRecord(payload) ||
    !Array.isArray(payload.runs) ||
    !payload.runs.every(isRecentRun) ||
    !Array.isArray(payload.activities) ||
    !payload.activities.every(isRecentRunActivity)
  ) {
    throw new Error("The runs service returned an invalid response.");
  }

  return {
    runs: payload.runs,
    activities: payload.activities,
  };
}
