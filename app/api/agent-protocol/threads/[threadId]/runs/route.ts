import { NextRequest, NextResponse } from "next/server";
import {
  fetchAuthenticatedBackend,
  proxyAuthenticatedResponse,
} from "@/lib/server/authenticated-backend-fetch";
import { forwardIdempotencyKey } from "@/lib/server/proxy-headers";

interface RouteContext {
  params: Promise<{
    threadId: string;
  }>;
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const { threadId } = await params;
    const body = await request.json();
    const result = await fetchAuthenticatedBackend(
      `/api/v1/agent-protocol/threads/${encodeURIComponent(threadId)}/runs`,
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
  } catch {
    return NextResponse.json(
      { detail: "Unable to start agent run" },
      { status: 502 },
    );
  }
}
