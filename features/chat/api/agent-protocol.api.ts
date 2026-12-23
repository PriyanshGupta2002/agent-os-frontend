import { apiError } from "@/lib/api/errors";
import {
  clearPendingIdempotencyKey,
  idempotencyKeyFor,
  stableRequestId,
} from "@/lib/api/idempotency";

export interface StartRunResponse {
  type: "success";
  id: number;
  result: {
    runId: string;
  };
}

export interface CancelRunResponse {
  status: "success";
  message: string;
}

export interface ToolApprovalResponse {
  approval_id: string;
  run_id: string;
  conversation_id: string;
  provider: string;
  integration_name: string | null;
  tool_name: string;
  summary: string;
  arguments: Record<string, unknown>;
  allowed_decisions: string[];
  status: string;
  created_at: string;
  expires_at: string;
}

async function responseError(
  response: Response,
  fallback: string,
): Promise<Error> {
  const body = await response.text();
  let payload: unknown = null;

  if (body) {
    try {
      payload = JSON.parse(body) as unknown;
    } catch {
      payload = null;
    }
  }

  return apiError(payload, fallback, response.headers);
}

export async function startRun(
  threadId: string,
  message: string,
  signal?: AbortSignal,
  idempotencyKey?: string,
): Promise<StartRunResponse> {
  const slot = `run.start:${threadId}`;
  const requestKey = idempotencyKeyFor(slot, message, idempotencyKey);
  const response = await fetch(
    `/api/agent-protocol/threads/${encodeURIComponent(threadId)}/runs`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": requestKey,
      },
      body: JSON.stringify({
        id: stableRequestId(requestKey),
        method: "run.start",
        params: {
          assistantId: "agentos-supervisor",
          input: {
            messages: [
              {
                role: "user",
                content: message,
              },
            ],
          },
        },
      }),
      signal,
    },
  );

  if (!response.ok) {
    throw await responseError(response, "Failed to start agent run.");
  }

  const payload: unknown = await response.json();
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("type" in payload) ||
    payload.type !== "success" ||
    !("id" in payload) ||
    typeof payload.id !== "number" ||
    !("result" in payload) ||
    typeof payload.result !== "object" ||
    payload.result === null ||
    !("runId" in payload.result) ||
    typeof payload.result.runId !== "string"
  ) {
    throw new Error("AgentOS returned an invalid run-start response.");
  }

  if (!idempotencyKey?.trim()) {
    clearPendingIdempotencyKey(slot);
  }

  return {
    type: "success",
    id: payload.id,
    result: { runId: payload.result.runId },
  };
}

export async function cancelRun(
  threadId: string,
  runId: string,
  idempotencyKey?: string,
): Promise<CancelRunResponse> {
  const slot = `run.cancel:${threadId}:${runId}`;
  const response = await fetch(
    `/api/agent-protocol/threads/${encodeURIComponent(threadId)}/runs/${encodeURIComponent(runId)}/cancel`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKeyFor(
          slot,
          `${threadId}:${runId}`,
          idempotencyKey,
        ),
      },
    },
  );

  if (!response.ok) {
    throw await responseError(response, "Failed to interrupt agent run.");
  }

  const payload: unknown = await response.json();
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("status" in payload) ||
    payload.status !== "success" ||
    !("message" in payload) ||
    typeof payload.message !== "string"
  ) {
    throw new Error("AgentOS returned an invalid cancellation response.");
  }

  if (!idempotencyKey?.trim()) {
    clearPendingIdempotencyKey(slot);
  }

  return {
    status: "success",
    message: payload.message,
  };
}

export async function resolveApproval(
  threadId: string,
  runId: string,
  approvalId: string,
  decision: "approve" | "reject" | "respond",
  message?: string,
  idempotencyKey?: string,
): Promise<ToolApprovalResponse> {
  const slot = `approval.resolve:${threadId}:${runId}:${approvalId}`;
  const response = await fetch(
    `/api/agent-protocol/threads/${encodeURIComponent(threadId)}/runs/${encodeURIComponent(runId)}/approvals/${encodeURIComponent(approvalId)}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKeyFor(
          slot,
          JSON.stringify({ decision, message: message ?? null }),
          idempotencyKey,
        ),
      },
      body: JSON.stringify({
        decision,
        ...(message === undefined ? {} : { message }),
      }),
    },
  );

  if (!response.ok) {
    throw await responseError(response, "Failed to respond to the approval request.");
  }

  const payload: unknown = await response.json();
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("approval_id" in payload) ||
    typeof payload.approval_id !== "string" ||
    !("status" in payload) ||
    typeof payload.status !== "string"
  ) {
    throw new Error("AgentOS returned an invalid approval response.");
  }

  if (!idempotencyKey?.trim()) {
    clearPendingIdempotencyKey(slot);
  }

  return payload as ToolApprovalResponse;
}
