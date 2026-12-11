import { NextRequest, NextResponse } from "next/server";
import {
  fetchAuthenticatedBackend,
  proxyAuthenticatedResponse,
} from "@/lib/server/authenticated-backend-fetch";

interface RouteContext {
  params: Promise<{
    threadId: string;
    runId: string;
  }>;
}

export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const { threadId, runId } = await params;
    const searchParams = request.nextUrl.searchParams;
    const since = searchParams.get("since") ?? "0";

    if (!/^\d+$/.test(since)) {
      return NextResponse.json(
        { detail: "Invalid since parameter" },
        { status: 400 },
      );
    }

    const result = await fetchAuthenticatedBackend(
      `/api/v1/agent-protocol/threads/${encodeURIComponent(threadId)}/runs/${encodeURIComponent(runId)}/events?since=${since}`,
      {
        method: "GET",
        headers: { Accept: "text/event-stream" },
        cache: "no-store",
        signal: request.signal,
      },
    );

    if (!result.response.ok || !result.response.body) {
      return proxyAuthenticatedResponse(result);
    }

    return proxyAuthenticatedResponse(result, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw error;
    }

    return NextResponse.json(
      { detail: "Unable to connect to agent event stream" },
      { status: 502 },
    );
  }
}
