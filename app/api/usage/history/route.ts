import { NextRequest, NextResponse } from "next/server";

import {
  fetchAuthenticatedBackend,
  proxyAuthenticatedResponse,
} from "@/lib/server/authenticated-backend-fetch";

export async function GET(request: NextRequest) {
  const from = request.nextUrl.searchParams.get("from") ?? undefined;
  const to = request.nextUrl.searchParams.get("to") ?? undefined;
  const limit = request.nextUrl.searchParams.get("limit") ?? undefined;
  const cursor = request.nextUrl.searchParams.get("cursor") ?? undefined;

  if (limit && !/^[1-9]\d*$/.test(limit)) {
    return NextResponse.json(
      { detail: "Invalid limit parameter" },
      { status: 400 },
    );
  }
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
  if (limit) qs.set("limit", limit);
  if (cursor) qs.set("cursor", cursor);

  try {
    const result = await fetchAuthenticatedBackend(
      `/api/v1/usage/history${qs.toString() ? `?${qs.toString()}` : ""}`,
      { method: "GET", signal: request.signal },
    );
    return proxyAuthenticatedResponse(result);
  } catch {
    return NextResponse.json(
      { detail: "Unable to fetch usage history" },
      { status: 502 },
    );
  }
}
