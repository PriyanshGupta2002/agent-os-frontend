import { NextRequest, NextResponse } from "next/server";
import {
  fetchAuthenticatedBackend,
  proxyAuthenticatedResponse,
} from "@/lib/server/authenticated-backend-fetch";
import { forwardIdempotencyKey } from "@/lib/server/proxy-headers";

interface RouteContext {
  params: Promise<{
    threadId: string;
    runId: string;
    approvalId: string;
  }>;
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const { threadId, runId, approvalId } = await params;
    const body = await request.json();
    const result = await fetchAuthenticatedBackend(
      `/api/v1/agent-protocol/threads/${encodeURIComponent(threadId)}/runs/${encodeURIComponent(runId)}/approvals/${encodeURIComponent(approvalId)}`,
      {
        method: "POST",
        headers: forwardIdempotencyKey(request, {
          "Content-Type": "application/json",
        }),
        body: JSON.stringify(body),
        signal: request.signal,
      },
    );

    return proxyAuthenticatedResponse(result);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    return NextResponse.json(
      { detail: "Unable to respond to approval request" },
      { status: 502 },
    );
  }
}
