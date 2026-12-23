import "server-only";

import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
} from "@/lib/auth/cookies";
import { copyRateLimitHeaders } from "@/lib/server/proxy-headers";

const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
};

interface RefreshedAccessToken {
  token: string;
  maxAge: number;
}

export interface AuthenticatedBackendResult {
  response: Response;
  refreshedAccessToken?: RefreshedAccessToken;
  clearAuthCookies: boolean;
}

interface RefreshResponse {
  access_token: string;
  expires_in: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseRefreshResponse(value: unknown): RefreshResponse {
  if (
    !isRecord(value) ||
    typeof value.access_token !== "string" ||
    typeof value.expires_in !== "number" ||
    !Number.isSafeInteger(value.expires_in) ||
    value.expires_in <= 0
  ) {
    throw new Error("Invalid token refresh response");
  }

  return {
    access_token: value.access_token,
    expires_in: value.expires_in,
  };
}

function unauthorizedResponse() {
  return Response.json({ detail: "Not authenticated" }, { status: 401 });
}

export async function fetchAuthenticatedBackend(
  path: string,
  init: RequestInit = {},
): Promise<AuthenticatedBackendResult> {
  const backendUrl = process.env.BACKEND_API_URL;
  if (!backendUrl) {
    return {
      response: Response.json(
        { detail: "Backend URL is not configured" },
        { status: 500 },
      ),
      clearAuthCookies: false,
    };
  }

  const cookieStore = await cookies();
  const accessToken = cookieStore.get(ACCESS_TOKEN_COOKIE)?.value;
  const refreshToken = cookieStore.get(REFRESH_TOKEN_COOKIE)?.value;

  const sendRequest = (token: string) => {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${token}`);

    return fetch(`${backendUrl}${path}`, {
      ...init,
      headers,
      cache: init.cache ?? "no-store",
    });
  };

  const originalResponse = accessToken
    ? await sendRequest(accessToken)
    : undefined;

  if (originalResponse && originalResponse.status !== 401) {
    return { response: originalResponse, clearAuthCookies: false };
  }

  if (!refreshToken) {
    return {
      response: originalResponse ?? unauthorizedResponse(),
      clearAuthCookies: Boolean(accessToken),
    };
  }

  const refreshResponse = await fetch(`${backendUrl}/api/v1/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh_token: refreshToken }),
    cache: "no-store",
    signal: init.signal,
  });

  if (!refreshResponse.ok) {
    if (refreshResponse.status !== 401 && refreshResponse.status !== 403) {
      return { response: refreshResponse, clearAuthCookies: false };
    }

    return {
      response: originalResponse ?? unauthorizedResponse(),
      clearAuthCookies: true,
    };
  }

  const refreshed = parseRefreshResponse(await refreshResponse.json());
  const response = await sendRequest(refreshed.access_token);

  return {
    response,
    refreshedAccessToken: {
      token: refreshed.access_token,
      maxAge: refreshed.expires_in,
    },
    clearAuthCookies: response.status === 401,
  };
}

export function proxyAuthenticatedResponse(
  result: AuthenticatedBackendResult,
  headers?: HeadersInit,
) {
  const responseHeaders = new Headers(headers);
  const contentType = result.response.headers.get("Content-Type");
  if (contentType && !responseHeaders.has("Content-Type")) {
    responseHeaders.set("Content-Type", contentType);
  }
  copyRateLimitHeaders(result.response.headers, responseHeaders);

  const response = new NextResponse(
    result.response.status === 204 ? null : result.response.body,
    {
      status: result.response.status,
      headers: responseHeaders,
    },
  );

  if (result.clearAuthCookies) {
    clearAuthCookies(response);
  } else if (result.refreshedAccessToken) {
    response.cookies.set(ACCESS_TOKEN_COOKIE, result.refreshedAccessToken.token, {
      ...cookieOptions,
      maxAge: result.refreshedAccessToken.maxAge,
    });
  }

  return response;
}

export function setAuthCookies(
  response: NextResponse,
  tokens: {
    accessToken: string;
    accessTokenMaxAge: number;
    refreshToken: string;
    refreshTokenMaxAge: number;
  },
) {
  response.cookies.set(ACCESS_TOKEN_COOKIE, tokens.accessToken, {
    ...cookieOptions,
    maxAge: tokens.accessTokenMaxAge,
  });
  response.cookies.set(REFRESH_TOKEN_COOKIE, tokens.refreshToken, {
    ...cookieOptions,
    path: "/api",
    maxAge: tokens.refreshTokenMaxAge,
  });
}

export function clearAuthCookies(response: NextResponse) {
  response.cookies.set(ACCESS_TOKEN_COOKIE, "", {
    ...cookieOptions,
    maxAge: 0,
  });
  response.cookies.set(REFRESH_TOKEN_COOKIE, "", {
    ...cookieOptions,
    path: "/api",
    maxAge: 0,
  });
}
