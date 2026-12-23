import { afterEach, describe, expect, it, vi } from "vitest";

import { idempotencyKeyFor } from "@/lib/api/idempotency";

import { loginUser, logoutUser, registerUser } from "./auth.api";

const credentials = { email: "a@example.com", password: "password123" };

function stubFetch(impl: () => Promise<Response>) {
  vi.stubGlobal("fetch", vi.fn(impl));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("loginUser error parsing", () => {
  it("shows the backend string detail", async () => {
    stubFetch(async () =>
      Response.json({ detail: "Invalid credentials" }, { status: 401 }),
    );
    await expect(loginUser(credentials)).rejects.toThrow(
      "Invalid credentials",
    );
  });

  it("falls back for non-string details instead of showing [object Object]", async () => {
    stubFetch(async () =>
      Response.json(
        { detail: [{ msg: "value is not a valid email" }] },
        { status: 422 },
      ),
    );
    await expect(loginUser(credentials)).rejects.toThrow("Login failed");
  });

  it("surfaces Retry-After on rate limiting", async () => {
    stubFetch(async () =>
      Response.json(
        { detail: "Rate limit exceeded" },
        { status: 429, headers: { "Retry-After": "60" } },
      ),
    );
    await expect(loginUser(credentials)).rejects.toThrow(
      "Rate limit exceeded Try again in 60 seconds.",
    );
  });

  it("falls back when the error body is not JSON", async () => {
    stubFetch(async () => new Response("oops", { status: 502 }));
    await expect(loginUser(credentials)).rejects.toThrow("Login failed");
  });

  it("shows a friendly message when the network fails", async () => {
    stubFetch(async () => {
      throw new TypeError("Failed to fetch");
    });
    await expect(loginUser(credentials)).rejects.toThrow(
      "Could not reach the authentication service. Please try again.",
    );
  });
});

describe("logoutUser", () => {
  it("clears pending idempotency keys on successful logout", async () => {
    const slot = "test.logout-clears";
    const before = idempotencyKeyFor(slot, "payload");
    stubFetch(async () => new Response(null, { status: 204 }));

    await logoutUser();

    expect(idempotencyKeyFor(slot, "payload")).not.toBe(before);
  });

  it("keeps pending keys when logout fails due to a network error", async () => {
    const slot = "test.logout-network-failure";
    const before = idempotencyKeyFor(slot, "payload");
    stubFetch(async () => {
      throw new TypeError("Failed to fetch");
    });

    await expect(logoutUser()).rejects.toThrow();
    expect(idempotencyKeyFor(slot, "payload")).toBe(before);
  });

  it("shows the fallback when the logout error body is not JSON", async () => {
    const slot = "test.logout-non-json";
    const before = idempotencyKeyFor(slot, "payload");
    stubFetch(async () => new Response("oops", { status: 502 }));

    await expect(logoutUser()).rejects.toThrow("Could not log out.");
    expect(idempotencyKeyFor(slot, "payload")).toBe(before);
  });

  it("keeps pending keys when logout fails", async () => {
    const slot = "test.logout-fails";
    const before = idempotencyKeyFor(slot, "payload");
    stubFetch(async () =>
      Response.json({ detail: "Could not log out." }, { status: 500 }),
    );

    await expect(logoutUser()).rejects.toThrow("Could not log out.");
    expect(idempotencyKeyFor(slot, "payload")).toBe(before);
  });
});

describe("registerUser error parsing", () => {
  it("shows the backend string detail", async () => {
    stubFetch(async () =>
      Response.json({ detail: "Email already registered" }, { status: 409 }),
    );
    await expect(registerUser(credentials)).rejects.toThrow(
      "Email already registered",
    );
  });

  it("shows a friendly message when the network fails", async () => {
    stubFetch(async () => {
      throw new TypeError("Failed to fetch");
    });
    await expect(registerUser(credentials)).rejects.toThrow(
      "Could not reach the authentication service. Please try again.",
    );
  });
});
