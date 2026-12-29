import { NextRequest, NextResponse } from "next/server";

import {
  fetchAuthenticatedBackend,
  proxyAuthenticatedResponse,
} from "@/lib/server/authenticated-backend-fetch";

interface RouteContext {
  params: Promise<{
    messageId: string;
  }>;
}

async function forwardFeedbackRequest(
  request: NextRequest,
  messageId: string,
  method: "GET" | "POST",
) {
  try {
    let body: string | undefined;
    if (method === "POST") {
      body = await request.text();
    }
    const result = await fetchAuthenticatedBackend(
      `/api/v1/messages/${encodeURIComponent(messageId)}/feedback`,
      {
        method,
        ...(body
          ? {
              body,
              headers: { "Content-Type": "application/json" },
            }
          : {}),
        cache: "no-store",
        signal: request.signal,
      },
    );
    return proxyAuthenticatedResponse(result);
  } catch {
    return NextResponse.json(
      { detail: "Backend unavailable" },
      { status: 502 },
    );
  }
}

export async function GET(
  request: NextRequest,
  { params }: RouteContext,
) {
  const { messageId } = await params;
  return forwardFeedbackRequest(request, messageId, "GET");
}

export async function POST(
  request: NextRequest,
  { params }: RouteContext,
) {
  const { messageId } = await params;
  return forwardFeedbackRequest(request, messageId, "POST");
}
