import { NextResponse } from "next/server";
import { copyRateLimitHeaders } from "@/lib/server/proxy-headers";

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

    const backendResponse = await fetch(`${backendUrl}/api/v1/auth/register`, {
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

    const data = await backendResponse.json();
    const headers = new Headers();
    copyRateLimitHeaders(backendResponse.headers, headers);

    return NextResponse.json(data, {
      status: backendResponse.status,
      headers,
    });
  } catch {
    return NextResponse.json(
      { detail: "Unable to connect to authentication service" },
      { status: 502 },
    );
  }
}
