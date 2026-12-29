import { NextRequest, NextResponse } from "next/server";

import {
  fetchAuthenticatedBackend,
  proxyAuthenticatedResponse,
} from "@/lib/server/authenticated-backend-fetch";

export async function GET(request: NextRequest) {
  const from = request.nextUrl.searchParams.get("from") ?? undefined;
  const to = request.nextUrl.searchParams.get("to") ?? undefined;

  if (from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) {
    return NextResponse.json(
      { detail: "Invalid from date. Use YYYY-MM-DD." },
      { status: 400 },
    );
  }
  if (to && !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    return NextResponse.json(
      { detail: "Invalid to date. Use YYYY-MM-DD." },
      { status: 400 },
    );
  }

  const qs = new URLSearchParams();
  if (from) qs.set("from", from);
  if (to) qs.set("to", to);
  const query = qs.toString();

  try {
    const result = await fetchAuthenticatedBackend(
      `/api/v1/usage/summary${query ? `?${query}` : ""}`,
      { method: "GET", signal: request.signal },
    );
    return proxyAuthenticatedResponse(result);
  } catch {
    return NextResponse.json(
      { detail: "Unable to fetch usage summary" },
      { status: 502 },
    );
  }
}
