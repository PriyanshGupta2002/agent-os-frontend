import { NextRequest, NextResponse } from "next/server";
import {
  fetchAuthenticatedBackend,
  proxyAuthenticatedResponse,
} from "@/lib/server/authenticated-backend-fetch";
import { forwardIdempotencyKey } from "@/lib/server/proxy-headers";

// GET: Fetch conversations
export async function GET() {
  try {
    const result = await fetchAuthenticatedBackend("/api/v1/conversations", {
      method: "GET",
    });
    return proxyAuthenticatedResponse(result);
  } catch {
    return NextResponse.json(
      { detail: "Backend unavailable" },
      { status: 502 },
    );
  }
}

// POST: Create conversation
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const result = await fetchAuthenticatedBackend("/api/v1/conversations", {
      method: "POST",
      body: JSON.stringify(body),
      headers: forwardIdempotencyKey(request, {
        "Content-Type": "application/json",
      }),
    });
    return proxyAuthenticatedResponse(result);
  } catch {
    return NextResponse.json(
      { detail: "Backend unavailable" },
      { status: 502 },
    );
  }
}
