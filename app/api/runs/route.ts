import { NextRequest, NextResponse } from "next/server";

import {
  fetchAuthenticatedBackend,
  proxyAuthenticatedResponse,
} from "@/lib/server/authenticated-backend-fetch";

export async function GET(request: NextRequest) {
  const limit = request.nextUrl.searchParams.get("limit") ?? "10";
  if (!/^[1-9]\d*$/.test(limit) || Number(limit) > 50) {
    return NextResponse.json(
      { detail: "Invalid limit parameter" },
      { status: 400 },
    );
  }

  try {
    const result = await fetchAuthenticatedBackend(
      `/api/v1/runs?limit=${limit}`,
      { method: "GET", signal: request.signal },
    );
    return proxyAuthenticatedResponse(result);
  } catch {
    return NextResponse.json(
      { detail: "Unable to fetch runs and activity" },
      { status: 502 },
    );
  }
}
