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

export async function GET(
  request: NextRequest,
  { params }: RouteContext,
) {
  const { messageId } = await params;

  try {
    const result = await fetchAuthenticatedBackend(
      `/api/v1/usage/messages/${encodeURIComponent(messageId)}`,
      { method: "GET", signal: request.signal },
    );
    return proxyAuthenticatedResponse(result);
  } catch {
    return NextResponse.json(
      { detail: "Unable to fetch message usage" },
      { status: 502 },
    );
  }
}
