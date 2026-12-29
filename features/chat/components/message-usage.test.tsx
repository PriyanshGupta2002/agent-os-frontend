// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { MessageUsageResponse } from "@/features/usage/types/usage.types";
import { MessageUsage } from "./message-usage";

function usageResponse(overrides: Partial<MessageUsageResponse> = {}): MessageUsageResponse {
  return {
    message_id: "m1",
    conversation_id: "c1",
    run_id: null,
    aggregate_input_tokens: 100,
    aggregate_output_tokens: 40,
    aggregate_estimated_usd: null,
    aggregate_estimated_inr: null,
    pricing_status: "unpriced",
    usage_available: true,
    invocations: [
      {
        invocation_id: "i1",
        provider: "openai",
        model: "gpt-4",
        input_tokens: 60,
        output_tokens: 20,
        cached_input_tokens: null,
        reasoning_tokens: null,
        estimated_usd: null,
        estimated_inr: null,
        pricing_status: "unpriced",
        usage_available: true,
        recorded_at: "2026-01-01T00:00:00Z",
      },
    ],
    models: [
      {
        provider: "openai",
        model: "gpt-4",
        invocation_count: 1,
        input_tokens: 60,
        output_tokens: 20,
        estimated_usd: null,
        estimated_inr: null,
        unpriced_invocations: 1,
      },
    ],
    ...overrides,
  };
}

function stubFetch(handler: (url: string, init?: RequestInit) => Promise<Response>) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => handler(url, init));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status });
}

function renderMessageUsage(messageId = "m1") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MessageUsage messageId={messageId} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("MessageUsage", () => {
  it("renders the usage toggle and expands to show aggregated tokens", async () => {
    stubFetch(() => Promise.resolve(jsonResponse(usageResponse())));
    renderMessageUsage();

    const toggle = await screen.findByRole("button", { name: "Show usage details" });
    expect(toggle).toBeTruthy();

    fireEvent.click(toggle);
    expect(await screen.findByText("100 in")).toBeTruthy();
    expect(screen.getByText("40 out")).toBeTruthy();
  });

  it("shows Unpriced instead of a zero cost when pricing is not configured", async () => {
    stubFetch(() => Promise.resolve(jsonResponse(usageResponse())));
    renderMessageUsage();

    fireEvent.click(await screen.findByRole("button", { name: "Show usage details" }));
    await waitFor(() => expect(screen.getAllByText("Unpriced").length).toBeGreaterThan(0));

    expect(screen.queryByText(/\$0/)).toBeNull();
  });

  it("shows the invocation breakdown when expanded", async () => {
    stubFetch(() => Promise.resolve(jsonResponse(usageResponse())));
    renderMessageUsage();

    fireEvent.click(await screen.findByRole("button", { name: "Show usage details" }));
    expect(await screen.findByText("gpt-4")).toBeTruthy();
    expect(screen.getByText("60 in")).toBeTruthy();
  });

  it("shows a no-usage message when usage is unavailable", async () => {
    stubFetch(() => Promise.resolve(jsonResponse(usageResponse({ usage_available: false, invocations: [], models: [] }))));
    renderMessageUsage();

    fireEvent.click(await screen.findByRole("button", { name: "Show usage details" }));
    expect(await screen.findByText("No usage recorded for this response.")).toBeTruthy();
  });

  it("shows an error message when the usage request fails", async () => {
    stubFetch(() => Promise.resolve(jsonResponse({ detail: "boom" }, 500)));
    renderMessageUsage();

    fireEvent.click(await screen.findByRole("button", { name: "Show usage details" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
  });
});
