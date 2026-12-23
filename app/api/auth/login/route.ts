import { NextResponse } from "next/server";
import { setAuthCookies } from "@/lib/server/authenticated-backend-fetch";
import { copyRateLimitHeaders } from "@/lib/server/proxy-headers";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function POST(request: Request) {
  const backendUrl = process.env.BACKEND_API_URL;

  if (!backendUrl) {
    return NextResponse.json(
      { detail: "Backend URL is not configured" },
      { status: 500 },
    );
  }

  try {
    const body = await request.json();

    const backendResponse = await fetch(`${backendUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email: body.email,
        password: body.password,
      }),
      cache: "no-store",
    });

    const data: unknown = await backendResponse.json();
    const responseHeaders = new Headers();
    copyRateLimitHeaders(backendResponse.headers, responseHeaders);

    if (!backendResponse.ok) {
      const detail =
        isRecord(data) && typeof data.detail === "string"
          ? data.detail
          : "Login failed";
      return NextResponse.json(
        { detail },
        { status: backendResponse.status, headers: responseHeaders },
      );
    }

    if (
      !isRecord(data) ||
      typeof data.access_token !== "string" ||
      typeof data.refresh_token !== "string" ||
      typeof data.expires_in !== "number" ||
      !Number.isSafeInteger(data.expires_in) ||
      data.expires_in <= 0 ||
      typeof data.refresh_token_expires_in !== "number" ||
      !Number.isSafeInteger(data.refresh_token_expires_in) ||
      data.refresh_token_expires_in <= 0 ||
      !isRecord(data.user)
    ) {
      return NextResponse.json(
        { detail: "Invalid authentication response" },
        { status: 502 },
      );
    }

    const response = NextResponse.json(
      { user: data.user },
      { headers: responseHeaders },
    );
    setAuthCookies(response, {
      accessToken: data.access_token,
      accessTokenMaxAge: data.expires_in,
      refreshToken: data.refresh_token,
      refreshTokenMaxAge: data.refresh_token_expires_in,
    });

    return response;
  } catch {
    return NextResponse.json(
      { detail: "Unable to connect to authentication service" },
      { status: 502 },
    );
  }
}
