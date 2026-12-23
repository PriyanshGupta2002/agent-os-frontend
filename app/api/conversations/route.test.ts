import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

const backendCalls = vi.hoisted(() =>
  [] as Array<{ path: string; init: RequestInit }>,
);

vi.mock("@/lib/server/authenticated-backend-fetch", () => ({
  fetchAuthenticatedBackend: vi.fn(async (path: string, init: RequestInit) => {
    backendCalls.push({ path, init });
    return {
      response: Response.json({ id: "conv-1" }, { status: 201 }),
      clearAuthCookies: false,
    };
  }),
  proxyAuthenticatedResponse: vi.fn(
    () =>
      new Response(JSON.stringify({ id: "conv-1" }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      }),
  ),
}));

import { POST } from "./route";

describe("POST /api/conversations", () => {
  it("forwards the Idempotency-Key to the backend", async () => {
    const request = new NextRequest("http://localhost/api/conversations", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": "conv-key-42",
      },
      body: JSON.stringify({ title: "Hello" }),
    });

    const response = await POST(request);

    expect(response.status).toBe(201);
    expect(backendCalls).toHaveLength(1);
    expect(backendCalls[0].path).toBe("/api/v1/conversations");
    const headers = new Headers(backendCalls[0].init.headers);
    expect(headers.get("Idempotency-Key")).toBe("conv-key-42");
    expect(headers.get("Content-Type")).toBe("application/json");
    expect(backendCalls[0].init.body).toBe(JSON.stringify({ title: "Hello" }));
  });

  it("omits the header when the client sent none", async () => {
    backendCalls.length = 0;
    const request = new NextRequest("http://localhost/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });

    await POST(request);

    const headers = new Headers(backendCalls[0].init.headers);
    expect(headers.get("Idempotency-Key")).toBeNull();
  });
});
