// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { FeedbackResponse } from "@/features/feedback/types/feedback.types";
import { AssistantFeedback } from "./assistant-feedback";

function feedbackResponse(action: "like" | "dislike", comment: string | null): FeedbackResponse {
  return {
    id: "f-1",
    user_id: "u1",
    conversation_id: "c1",
    message_id: "m1",
    action,
    comment,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
}

function jsonResponse(body: unknown, status = 200) {
  return Response.json(body, { status });
}

function stubFetch(handler: (url: string, init?: RequestInit) => Promise<Response>) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => handler(url, init));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function renderFeedback(messageId = "m1") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <AssistantFeedback messageId={messageId} />
    </QueryClientProvider>,
  );
}

async function waitReady() {
  await waitFor(() => {
    const like = screen.getByRole("button", { name: "Like this response" }) as HTMLButtonElement;
    expect(like.disabled).toBe(false);
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("AssistantFeedback", () => {
  it("renders Like/Dislike controls even when no feedback exists", async () => {
    stubFetch(() => Promise.resolve(jsonResponse(null)));
    renderFeedback();

    expect(await screen.findByRole("button", { name: "Like this response" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Dislike this response" })).toBeTruthy();
    const like = screen.getByRole("button", { name: "Like this response" }) as HTMLButtonElement;
    expect(like.getAttribute("aria-pressed")).toBe("false");
  });

  it("fetches existing feedback and reflects it in the controls", async () => {
    stubFetch(() =>
      Promise.resolve(jsonResponse(feedbackResponse("dislike", "meh"))),
    );
    renderFeedback();

    await waitFor(() => {
      const dislike = screen.getByRole("button", { name: "Dislike this response" });
      expect(dislike.getAttribute("aria-pressed")).toBe("true");
    });
    fireEvent.click(screen.getByRole("button", { name: "Add comment" }));
    const textarea = await screen.findByLabelText("Feedback comment") as HTMLTextAreaElement;
    expect(textarea.value).toBe("meh");
  });

  it("submits a like immediately on click", async () => {
    let seenInit: RequestInit | undefined;
    const fetchMock = stubFetch((url, init) => {
      if (init?.method === "POST") {
        seenInit = init;
        return Promise.resolve(jsonResponse(feedbackResponse("like", null)));
      }
      return Promise.resolve(jsonResponse(null));
    });
    renderFeedback();

    await waitReady();
    fireEvent.click(await screen.findByRole("button", { name: "Like this response" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/messages/m1/feedback",
        expect.objectContaining({ method: "POST" }),
      );
    });
    expect(seenInit?.body).toContain('"action":"like"');
  });

  it("preserves the existing comment when updating the action", async () => {
    const posted: unknown[] = [];
    stubFetch((url, init) => {
      if (init?.method === "POST") {
        posted.push(JSON.parse(String(init.body)));
        return Promise.resolve(jsonResponse(feedbackResponse("dislike", "meh")));
      }
      return Promise.resolve(jsonResponse(feedbackResponse("like", "meh")));
    });
    renderFeedback();

    await waitFor(() => {
      const like = screen.getByRole("button", { name: "Like this response" });
      expect(like.getAttribute("aria-pressed")).toBe("true");
    });
    fireEvent.click(screen.getByRole("button", { name: "Dislike this response" }));

    await waitFor(() => {
      expect(posted).toEqual([{ action: "dislike", comment: "meh" }]);
    });
  });

  it("opens a comment dialog and submits the comment on Submit", async () => {
    const posted: unknown[] = [];
    let currentFeedback: FeedbackResponse | null = null;
    stubFetch((url, init) => {
      if (init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        posted.push(body);
        currentFeedback = feedbackResponse(body.action, body.comment ?? null);
        return Promise.resolve(jsonResponse(currentFeedback));
      }
      return Promise.resolve(jsonResponse(currentFeedback));
    });
    renderFeedback();

    await waitReady();
    fireEvent.click(await screen.findByRole("button", { name: "Like this response" }));
    await waitFor(() => {
      const like = screen.getByRole("button", { name: "Like this response" }) as HTMLButtonElement;
      expect(like.getAttribute("aria-pressed")).toBe("true");
    });
    await waitFor(() => {
      expect(posted.length).toBe(1);
    });
    fireEvent.click(screen.getByRole("button", { name: "Add comment" }));

    const textarea = await screen.findByLabelText("Feedback comment") as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: "nice one" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));

    await waitFor(() => {
      expect(posted).toEqual([
        { action: "like", comment: null },
        { action: "like", comment: "nice one" },
      ]);
    });
  });

  it("does not resubmit when the selection and comment are unchanged", async () => {
    const posted: unknown[] = [];
    let currentFeedback: FeedbackResponse | null = null;
    stubFetch((url, init) => {
      if (init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        posted.push(body);
        currentFeedback = feedbackResponse(body.action, body.comment ?? null);
        return Promise.resolve(jsonResponse(currentFeedback));
      }
      return Promise.resolve(jsonResponse(currentFeedback));
    });
    renderFeedback();

    await waitReady();
    const like = await screen.findByRole("button", { name: "Like this response" });
    fireEvent.click(like);
    await waitFor(() => {
      expect(posted.length).toBe(1);
    });
    fireEvent.click(like);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(posted.length).toBe(1);
  });

  it("rolls back the optimistic selection when the mutation fails", async () => {
    stubFetch((url, init) => {
      if (init?.method === "POST") {
        return Promise.resolve(jsonResponse({ detail: "boom" }, 500));
      }
      return Promise.resolve(jsonResponse(null));
    });
    renderFeedback();

    await waitReady();
    fireEvent.click(await screen.findByRole("button", { name: "Like this response" }));

    await waitFor(() => {
      const like = screen.getByRole("button", { name: "Like this response" });
      expect(like.getAttribute("aria-pressed")).toBe("false");
    });
  });
});
