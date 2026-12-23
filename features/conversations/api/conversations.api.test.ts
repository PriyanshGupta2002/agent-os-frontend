import { afterEach, describe, expect, it, vi } from "vitest";

import { createConversation } from "./conversations.api";

const conversation = {
  id: "conv-1",
  user_id: "user-1",
  title: "New Conversation",
  is_archived: false,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

function stubFetchSequence(responses: Response[]) {
  const calls: RequestInit[] = [];
  const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
    calls.push(init ?? {});
    return responses.shift() ?? responses[responses.length - 1];
  });
  vi.stubGlobal("fetch", fetchMock);
  return { calls, fetchMock };
}

function sentKey(init: RequestInit): string | undefined {
  const headers = init.headers as Record<string, string> | undefined;
  return headers?.["Idempotency-Key"];
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createConversation idempotency", () => {
  it("reuses the same key when retrying after a failure", async () => {
    const { calls } = stubFetchSequence([
      Response.json({ detail: "Backend unavailable" }, { status: 502 }),
      Response.json(conversation, { status: 201 }),
    ]);

    await expect(createConversation({})).rejects.toThrow(
      "Backend unavailable",
    );
    await createConversation({});

    expect(sentKey(calls[0])).toBeTruthy();
    expect(sentKey(calls[1])).toBe(sentKey(calls[0]));
  });

  it("mints a new key after success and when the payload changes", async () => {
    const { calls } = stubFetchSequence([
      Response.json(conversation, { status: 201 }),
      Response.json(conversation, { status: 201 }),
      Response.json({ detail: "Backend unavailable" }, { status: 502 }),
      Response.json(conversation, { status: 201 }),
    ]);

    await createConversation({});
    await createConversation({});
    await expect(createConversation({ title: "Other" })).rejects.toThrow();
    await createConversation({ title: "Other" });

    expect(sentKey(calls[1])).not.toBe(sentKey(calls[0]));
    expect(sentKey(calls[3])).toBe(sentKey(calls[2]));
  });
});
