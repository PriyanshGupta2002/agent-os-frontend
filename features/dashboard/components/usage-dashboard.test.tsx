// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { UsageDashboard } from "./usage-dashboard";

const summary = {
  summary: {
    total_estimated_usd: 2.5,
    total_estimated_inr: 210,
    total_input_tokens: 1000,
    total_output_tokens: 400,
    total_cached_input_tokens: 0,
    total_reasoning_tokens: 0,
    total_invocations: 4,
    unpriced_invocations: 1,
    missing_usage_invocations: 0,
  },
  per_response_average: {
    average_cost_usd: 0.625,
    average_cost_inr: 52.5,
    priced_responses: 3,
    unpriced_responses: 1,
  },
  daily_timeline: [
    {
      date: "2026-01-01",
      input_tokens: 500,
      output_tokens: 200,
      estimated_usd: 1.5,
      estimated_inr: 126,
      priced_invocations: 2,
      unpriced_invocations: 0,
    },
  ],
  model_breakdown: [
    {
      provider: "openai",
      model: "gpt-4",
      invocation_count: 3,
      input_tokens: 700,
      output_tokens: 280,
      estimated_usd: null,
      estimated_inr: null,
      unpriced_invocations: 1,
    },
  ],
  total_assistant_responses: 4,
};

const historyPage1 = {
  items: [
    {
      message_id: null,
      run_id: null,
      conversation_id: "c1",
      recorded_at: "2026-01-01T00:00:00Z",
      input_tokens: 500,
      output_tokens: 200,
      estimated_usd: null,
      estimated_inr: null,
      pricing_status: "unpriced",
      models: ["openai/gpt-4"],
    },
  ],
  next_cursor: "cursor-1",
};

const historyPage2 = {
  items: [
    {
      message_id: null,
      run_id: null,
      conversation_id: "c1",
      recorded_at: "2025-12-31T00:00:00Z",
      input_tokens: 100,
      output_tokens: 50,
      estimated_usd: null,
      estimated_inr: null,
      pricing_status: "unpriced",
      models: ["openai/gpt-4"],
    },
  ],
  next_cursor: null,
};

function stubFetch(handler: (url: string, init?: RequestInit) => Promise<Response>) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => handler(url, init));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status });
}


function renderDashboard() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <UsageDashboard />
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

describe("UsageDashboard", () => {
  it("renders summary cards, daily timeline, model breakdown and history", async () => {
    const fetchMock = stubFetch((url) => {
      if (url.includes("/api/usage/summary")) {
        return Promise.resolve(jsonResponse(summary));
      }
      if (url.includes("/api/usage/history")) {
        return Promise.resolve(jsonResponse(historyPage1));
      }
      return Promise.resolve(jsonResponse({}));
    });
    renderDashboard();

    expect(await screen.findByText("Total spend (USD)")).toBeTruthy();
    expect(await screen.findByText("$2.50")).toBeTruthy();
    expect(await screen.findByText("Total spend (INR)")).toBeTruthy();
    expect(await screen.findByText("₹210.00")).toBeTruthy();
    expect(await screen.findByText("Total input tokens")).toBeTruthy();
    expect(await screen.findByText("1,000")).toBeTruthy();
    expect(await screen.findByText("Daily usage")).toBeTruthy();
    expect((await screen.findAllByText("Jan 1")).length).toBeGreaterThan(0);
    expect(await screen.findByText("Model breakdown")).toBeTruthy();
    expect(await screen.findByText("openai")).toBeTruthy();
    expect(await screen.findByText("Usage history")).toBeTruthy();
    expect(await screen.findByText("openai/gpt-4")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api/usage/summary"),
      expect.objectContaining({ credentials: "include" }),
    );
  });

  it("loads more history with the cursor", async () => {
    let call = 0;
    stubFetch((url) => {
      if (url.includes("/api/usage/summary")) {
        return Promise.resolve(jsonResponse(summary));
      }
      call += 1;
      if (call === 1) {
        return Promise.resolve(jsonResponse(historyPage1));
      }
      expect(url).toContain("cursor=cursor-1");
      return Promise.resolve(jsonResponse(historyPage2));
    });
    renderDashboard();

    await screen.findByText("Usage history");
    const loadMore = await screen.findByRole("button", { name: "Load more" });
    fireEvent.click(loadMore);
    await waitFor(() => {
      expect(screen.getByText("Dec 31")).toBeTruthy();
    });
  });

  it("shows unpriced disclosure when totals are null", async () => {
    const unpricedSummary = {
      ...summary,
      summary: {
        ...summary.summary,
        total_estimated_usd: null,
        total_estimated_inr: null,
        unpriced_invocations: 2,
      },
    };
    stubFetch((url) => {
      if (url.includes("/api/usage/summary")) {
        return Promise.resolve(jsonResponse(unpricedSummary));
      }
      return Promise.resolve(jsonResponse({ items: [], next_cursor: null }));
    });
    renderDashboard();

    expect(await screen.findByText("Unpriced: no model pricing configured for these records.")).toBeTruthy();
    expect(screen.queryByText("$0.00")).toBeNull();
  });

  it("shows an empty state when there is no data", async () => {
    stubFetch((url) => {
      if (url.includes("/api/usage/summary")) {
        return Promise.resolve(jsonResponse({
          summary: {
            total_estimated_usd: null,
            total_estimated_inr: null,
            total_input_tokens: 0,
            total_output_tokens: 0,
            total_cached_input_tokens: 0,
            total_reasoning_tokens: 0,
            total_invocations: 0,
            unpriced_invocations: 0,
            missing_usage_invocations: 0,
          },
          per_response_average: { average_cost_usd: null, average_cost_inr: null, priced_responses: 0, unpriced_responses: 0 },
          daily_timeline: [],
          model_breakdown: [],
          total_assistant_responses: 0,
        }));
      }
      return Promise.resolve(jsonResponse({ items: [], next_cursor: null }));
    });
    renderDashboard();

    expect(await screen.findByText("No daily data for this range.")).toBeTruthy();
    expect(await screen.findByText("No model data.")).toBeTruthy();
    expect(await screen.findByText("No usage records yet. Start a chat to generate usage data.")).toBeTruthy();
  });
});
