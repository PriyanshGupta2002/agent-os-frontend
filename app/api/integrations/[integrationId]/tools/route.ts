import { NextRequest, NextResponse } from "next/server";

import {
  fetchAuthenticatedBackend,
  proxyAuthenticatedResponse,
} from "@/lib/server/authenticated-backend-fetch";

interface RouteContext {
  params: Promise<{ integrationId: string }>;
}

export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const { integrationId } = await params;
    const result = await fetchAuthenticatedBackend(
      `/api/v1/integrations/${encodeURIComponent(integrationId)}/tools`,
      { method: "GET", signal: request.signal, cache: "no-store" },
    );
    return proxyAuthenticatedResponse(result);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    return NextResponse.json(
      { detail: "Unable to connect to the integrations service" },
      { status: 502 },
    );
  }
}
