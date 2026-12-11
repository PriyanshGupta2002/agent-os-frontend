import { NextRequest, NextResponse } from "next/server";

import {
  fetchAuthenticatedBackend,
  proxyAuthenticatedResponse,
} from "@/lib/server/authenticated-backend-fetch";

export async function POST(request: NextRequest) {
  try {
    const result = await fetchAuthenticatedBackend(
      "/api/v1/integrations/github/connect",
      {
        method: "POST",
        signal: request.signal,
        cache: "no-store",
      },
    );
    return proxyAuthenticatedResponse(result);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    return NextResponse.json(
      { detail: "Unable to start GitHub authorization" },
      { status: 502 },
    );
  }
}
