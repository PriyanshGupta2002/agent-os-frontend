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

async function forwardConversationRequest(
  request: NextRequest,
  conversationId: string,
  method: "GET" | "PATCH" | "DELETE",
) {
  try {
    const body = method === "PATCH" ? await request.text() : undefined;
    const result = await fetchAuthenticatedBackend(
      `/api/v1/conversations/${encodeURIComponent(conversationId)}`,
      {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body,
        cache: "no-store",
        signal: request.signal,
      },
    );

    return proxyAuthenticatedResponse(result);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    return NextResponse.json(
      { detail: "Unable to connect to the conversations service" },
      { status: 502 },
    );
  }
}

export async function GET(
  request: NextRequest,
  { params }: RouteContext,
) {
  const { conversationId } = await params;
  return forwardConversationRequest(request, conversationId, "GET");
}

export async function PATCH(
  request: NextRequest,
  { params }: RouteContext,
) {
  const { conversationId } = await params;
  return forwardConversationRequest(request, conversationId, "PATCH");
}

export async function DELETE(
  request: NextRequest,
  { params }: RouteContext,
) {
  const { conversationId } = await params;
  return forwardConversationRequest(request, conversationId, "DELETE");
}
