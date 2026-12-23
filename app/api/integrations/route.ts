import { NextRequest, NextResponse } from "next/server";

import {
  fetchAuthenticatedBackend,
  proxyAuthenticatedResponse,
} from "@/lib/server/authenticated-backend-fetch";
import { forwardIdempotencyKey } from "@/lib/server/proxy-headers";

export async function GET(request: NextRequest) {
  try {
    const result = await fetchAuthenticatedBackend("/api/v1/integrations", {
      method: "GET",
      signal: request.signal,
      cache: "no-store",
    });
    return proxyAuthenticatedResponse(result);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    return NextResponse.json(
      { detail: "Unable to connect to the integrations service" },
      { status: 502 },
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.text();
    const result = await fetchAuthenticatedBackend("/api/v1/integrations", {
      method: "POST",
      headers: forwardIdempotencyKey(request, {
        "Content-Type": "application/json",
      }),
      body,
      signal: request.signal,
      cache: "no-store",
    });
    return proxyAuthenticatedResponse(result);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    return NextResponse.json(
      { detail: "Unable to connect to the integrations service" },
      { status: 502 },
    );
  }
}
