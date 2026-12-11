import { NextResponse } from "next/server";
import {
  fetchAuthenticatedBackend,
  proxyAuthenticatedResponse,
} from "@/lib/server/authenticated-backend-fetch";

export async function GET() {
  try {
    const result = await fetchAuthenticatedBackend("/api/v1/auth/me", {
      method: "GET",
    });
    return proxyAuthenticatedResponse(result);
  } catch {
    return NextResponse.json(
      { detail: "Unable to connect to authentication service" },
      { status: 502 },
    );
  }
}
