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

async function responseError(
  response: Response,
  fallback: string,
): Promise<Error> {
  const body = await response.text();

  if (body) {
    try {
      const payload: unknown = JSON.parse(body);
      if (
        typeof payload === "object" &&
        payload !== null &&
        "detail" in payload &&
        typeof payload.detail === "string"
      ) {
        return new Error(payload.detail);
      }
      if (
        typeof payload === "object" &&
        payload !== null &&
        "message" in payload &&
        typeof payload.message === "string"
      ) {
        return new Error(payload.message);
      }
    } catch {
      return new Error(body);
    }
  }

  return new Error(fallback);
}

export async function startRun(
  threadId: string,
  message: string,
  signal?: AbortSignal,
): Promise<StartRunResponse> {
  const response = await fetch(
    `/api/agent-protocol/threads/${encodeURIComponent(threadId)}/runs`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        id: Date.now(),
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

  return {
    type: "success",
    id: payload.id,
    result: { runId: payload.result.runId },
  };
}

export async function cancelRun(
  threadId: string,
  runId: string,
): Promise<CancelRunResponse> {
  const response = await fetch(
    `/api/agent-protocol/threads/${encodeURIComponent(threadId)}/runs/${encodeURIComponent(runId)}/cancel`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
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

  return {
    status: "success",
    message: payload.message,
  };
}
