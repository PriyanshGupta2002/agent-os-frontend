import { NextRequest, NextResponse } from "next/server";
import {
  fetchAuthenticatedBackend,
  proxyAuthenticatedResponse,
} from "@/lib/server/authenticated-backend-fetch";

interface RouteContext {
  params: Promise<{
    conversationId: string;
  }>;
}

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const { conversationId } = await params;
    const result = await fetchAuthenticatedBackend(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}/messages`,
      {
        method: "GET",
      },
    );

    return proxyAuthenticatedResponse(result);
  } catch {
    return NextResponse.json(
      { detail: "Unable to fetch conversation messages" },
      { status: 502 },
    );
  }
}
