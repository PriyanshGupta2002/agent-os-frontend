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
  }>;
}

export async function POST(
  request: NextRequest,
  { params }: RouteContext,
) {
  try {
    const { threadId, runId } = await params;
    const result = await fetchAuthenticatedBackend(
      `/api/v1/agent-protocol/threads/${encodeURIComponent(threadId)}/runs/${encodeURIComponent(runId)}/cancel`,
      {
        method: "POST",
        headers: forwardIdempotencyKey(request),
        cache: "no-store",
        signal: request.signal,
      },
    );

    return proxyAuthenticatedResponse(result);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    return NextResponse.json(
      { detail: "Unable to interrupt agent run" },
      { status: 502 },
    );
  }
}
