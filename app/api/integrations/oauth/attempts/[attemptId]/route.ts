import { NextRequest, NextResponse } from "next/server";

import {
  fetchAuthenticatedBackend,
  proxyAuthenticatedResponse,
} from "@/lib/server/authenticated-backend-fetch";

interface RouteContext {
  params: Promise<{ attemptId: string }>;
}

export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const { attemptId } = await params;
    const result = await fetchAuthenticatedBackend(
      `/api/v1/integrations/oauth/attempts/${encodeURIComponent(attemptId)}`,
      { method: "GET", signal: request.signal, cache: "no-store" },
    );
    return proxyAuthenticatedResponse(result);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    return NextResponse.json(
      { detail: "Unable to check GitHub authorization status" },
      { status: 502 },
    );
  }
}
