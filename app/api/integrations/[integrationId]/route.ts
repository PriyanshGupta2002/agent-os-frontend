import { NextRequest, NextResponse } from "next/server";

import {
  fetchAuthenticatedBackend,
  proxyAuthenticatedResponse,
} from "@/lib/server/authenticated-backend-fetch";
import { forwardIdempotencyKey } from "@/lib/server/proxy-headers";

interface RouteContext {
  params: Promise<{ integrationId: string }>;
}

async function forwardIntegrationRequest(
  request: NextRequest,
  integrationId: string,
  method: "GET" | "DELETE",
) {
  try {
    const result = await fetchAuthenticatedBackend(
      `/api/v1/integrations/${encodeURIComponent(integrationId)}`,
      {
        method,
        headers: forwardIdempotencyKey(request),
        signal: request.signal,
        cache: "no-store",
      },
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

export async function GET(request: NextRequest, { params }: RouteContext) {
  const { integrationId } = await params;
  return forwardIntegrationRequest(request, integrationId, "GET");
}

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  const { integrationId } = await params;
  return forwardIntegrationRequest(request, integrationId, "DELETE");
}
