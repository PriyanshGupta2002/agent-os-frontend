// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ConversationMessage } from "@/features/conversations/types/conversations.types";
import { messageKeys } from "../hooks/use-messages";

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  start: vi.fn(),
  selectedId: null as string | null,
  selectConversation: vi.fn((id: string | undefined) => {
    mocks.selectedId = id ?? null;
  }),
}));

const voiceMock = vi.hoisted(() => ({
  options: null as
    | {
        onBeforeStart?: () => void;
        onFinalTranscript?: (text: string) => void;
      }
    | null,
  controller: null as ReturnType<
    typeof import("../hooks/use-voice-dictation").useVoiceDictation
  > | null,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace, refresh: vi.fn() }),
}));

vi.mock("../hooks/use-voice-dictation", () => ({
  useVoiceDictation: (options: {
    onBeforeStart?: () => void;
    onFinalTranscript?: (text: string) => void;
  }) => {
    voiceMock.options = options;
    return voiceMock.controller;
  },
}));

vi.mock("../hooks/use-agent-run", () => ({
  useAgentRun: () => ({
    state: {
      conversationId: null,
      runId: null,
      lastEventSeq: null,
      status: "idle",
      error: null,
      cancelRequested: false,
      activities: [],
      approvals: [],
      messages: [],
    },
    selectedConversationId: mocks.selectedId,
    selectConversation: mocks.selectConversation,
    start: mocks.start,
    cancelActiveRun: vi.fn(),
    resolveApproval: vi.fn(),
  }),
}));

import { ChatRuntimeProvider } from "./chat-runtime-provider";
import { ChatInterface } from "./chat-interface";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function historyMessage(
  conversationId: string,
  content: string,
): ConversationMessage {
  return {
    id: `m-${content}`,
    conversation_id: conversationId,
    role: "user",
    content,
    created_at: "2026-01-01T00:00:00Z",
  };
}

function stubFetch(handler: (url: string) => Promise<Response>) {
  const fetchMock = vi.fn(async (url: string) => handler(url));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function renderChat(conversationId?: string, seed?: (qc: QueryClient) => void) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  seed?.(queryClient);
  const tree = (id?: string) => (
    <QueryClientProvider client={queryClient}>
      <ChatRuntimeProvider>
        <ChatInterface conversationId={id} />
      </ChatRuntimeProvider>
    </QueryClientProvider>
  );
  const view = render(tree(conversationId));
  return { ...view, rerenderChat: (id: string) => view.rerender(tree(id)) };
}

function createVoiceController() {
  return {
    status: "idle" as const,
    language: "auto" as const,
    activeLanguage: null,
    detectionStatus: "idle" as const,
    detectedLanguage: null,
    analyser: null,
    setLanguage: vi.fn(),
    partialText: "",
    progress: null,
    progressLabel: null,
    error: null,
    isBusy: false,
    start: vi.fn(async () => undefined),
    stop: vi.fn(async () => undefined),
    cancel: vi.fn(async () => undefined),
    retry: vi.fn(async () => undefined),
    dismissError: vi.fn(),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.selectedId = null;
  mocks.start.mockResolvedValue({ runId: "run-1", status: "completed" });
  voiceMock.options = null;
  voiceMock.controller = createVoiceController();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("existing conversation navigation", () => {
  it("renders cached history immediately without New Chat empty state or generic loader", () => {
    stubFetch(() => deferred<Response>().promise);
    renderChat("c1", (qc) =>
      qc.setQueryData(messageKeys.all("c1"), {
        messages: [historyMessage("c1", "cached hello")],
        total: 1,
      }),
    );

    expect(screen.getByText("cached hello")).toBeTruthy();
    expect(screen.queryByText("Where should we start?")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("confines loading to a skeleton in the message area while history is uncached", async () => {
    const gate = deferred<Response>();
    stubFetch((url) => {
      if (url.includes("/messages")) return gate.promise;
      return Promise.resolve(
        Response.json({
          id: "c2",
          user_id: "u1",
          title: "Second",
          is_archived: false,
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-01T00:00:00Z",
        }),
      );
    });
    renderChat("c2");

    expect(screen.getByRole("status")).toBeTruthy();
    expect(screen.queryByText("Where should we start?")).toBeNull();
    expect(screen.getByLabelText("Message AgentOS")).toBeTruthy();

    gate.resolve(
      Response.json({
        messages: [historyMessage("c2", "loaded now")],
        total: 1,
      }),
    );
    expect(await screen.findByText("loaded now")).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("ignores a late response for a previously selected conversation", async () => {
    const gates = new Map<string, ReturnType<typeof deferred<Response>>>();
    stubFetch((url) => {
      if (url.includes("/messages")) {
        const gate = deferred<Response>();
        gates.set(url, gate);
        return gate.promise;
      }
      const id = url.split("/").pop();
      return Promise.resolve(
        Response.json({
          id,
          user_id: "u1",
          title: "T",
          is_archived: false,
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-01T00:00:00Z",
        }),
      );
    });
    const { rerenderChat } = renderChat("c1");

    rerenderChat("c2");
    await waitFor(() => expect(gates.size).toBeGreaterThanOrEqual(2));

    const c2Gate = [...gates.entries()].find(([url]) =>
      url.includes("/c2/"),
    )![1];
    const c1Gate = [...gates.entries()].find(([url]) =>
      url.includes("/c1/"),
    )![1];
    c2Gate.resolve(
      Response.json({
        messages: [historyMessage("c2", "second conversation")],
        total: 1,
      }),
    );
    expect(await screen.findByText("second conversation")).toBeTruthy();

    c1Gate.resolve(
      Response.json({
        messages: [historyMessage("c1", "first conversation")],
        total: 1,
      }),
    );
    await waitFor(() =>
      expect(screen.queryByText("first conversation")).toBeNull(),
    );
    expect(screen.getByText("second conversation")).toBeTruthy();
  });
});

describe("sending messages", () => {
  it("shows the optimistic user message immediately and restores input on run failure", async () => {
    const startGate = deferred<{ runId: string; status: string }>();
    mocks.start.mockReturnValue(startGate.promise);
    stubFetch((url) => {
      if (url.includes("/messages")) {
        return Promise.resolve(Response.json({ messages: [], total: 0 }));
      }
      if (url.includes("/c1")) {
        return Promise.resolve(
          Response.json({
            id: "c1",
            user_id: "u1",
            title: "First",
            is_archived: false,
            created_at: "2026-01-01T00:00:00Z",
            updated_at: "2026-01-01T00:00:00Z",
          }),
        );
      }
      return Promise.resolve(Response.json({ messages: [], total: 0 }));
    });
    renderChat("c1", (qc) =>
      qc.setQueryData(messageKeys.all("c1"), { messages: [], total: 0 }),
    );

    const composer = screen.getByLabelText("Message AgentOS");
    fireEvent.change(composer, { target: { value: "hello agent" } });
    fireEvent.click(screen.getByLabelText("Send message"));

    expect(screen.getAllByText("hello agent").length).toBeGreaterThan(0);
    expect(mocks.start).toHaveBeenCalledWith("c1", "hello agent");

    startGate.reject(new Error("run failed"));
    await waitFor(() =>
      expect((composer as HTMLTextAreaElement).value).toBe("hello agent"),
    );
    expect(screen.getAllByText("hello agent").length).toBeGreaterThan(0);
  });

  it("keeps the first message visible during conversation creation and syncs the route once", async () => {
    const createGate = deferred<Response>();
    stubFetch((url) => {
      if (url === "/api/conversations") return createGate.promise;
      if (url.includes("/messages")) {
        return Promise.resolve(
          Response.json({
            messages: [historyMessage("real-1", "first hello")],
            total: 1,
          }),
        );
      }
      return Promise.resolve(
        Response.json({
          id: "real-1",
          user_id: "u1",
          title: "first hello",
          is_archived: false,
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-01T00:00:00Z",
        }),
      );
    });
    const { rerenderChat } = renderChat(undefined);

    const composer = screen.getByLabelText("Message AgentOS");
    fireEvent.change(composer, { target: { value: "first hello" } });
    fireEvent.click(screen.getByLabelText("Send message"));

    // Optimistic bubble is visible while creation is still in flight.
    expect(screen.getAllByText("first hello").length).toBeGreaterThan(0);
    expect(mocks.replace).not.toHaveBeenCalled();

    createGate.resolve(
      Response.json(
        {
          id: "real-1",
          user_id: "u1",
          title: "first hello",
          is_archived: false,
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-01T00:00:00Z",
        },
        { status: 201 },
      ),
    );

    await waitFor(() =>
      expect(mocks.replace).toHaveBeenCalledWith("/chat/real-1"),
    );
    // Simulate the router committing the new route (remount with real id).
    rerenderChat("real-1");
    expect(mocks.start).toHaveBeenCalledWith("real-1", "first hello");
    await waitFor(() =>
      expect(screen.getAllByText("first hello")).toHaveLength(1),
    );
  });
});

describe("feedback and usage wiring", () => {
  it("shows feedback controls only on assistant messages", async () => {
    const message = (id: string, role: "user" | "assistant", content: string) => ({
      id,
      conversation_id: "c1",
      role,
      content,
      created_at: "2026-01-01T00:00:00Z",
    });
    stubFetch((url) => {
      if (url.includes("/feedback")) {
        return Promise.resolve(Response.json(null));
      }
      if (url.includes("/usage/messages")) {
        return Promise.resolve(
          Response.json({
            message_id: "m-assistant",
            conversation_id: "c1",
            run_id: null,
            aggregate_input_tokens: 0,
            aggregate_output_tokens: 0,
            aggregate_estimated_usd: null,
            aggregate_estimated_inr: null,
            pricing_status: "unpriced",
            usage_available: false,
            invocations: [],
            models: [],
          }),
        );
      }
      return Promise.resolve(
        Response.json({
          id: "c1",
          user_id: "u1",
          title: "T",
          is_archived: false,
          created_at: "2026-01-01T00:00:00Z",
          updated_at: "2026-01-01T00:00:00Z",
        }),
      );
    });
    renderChat("c1", (qc) =>
      qc.setQueryData(messageKeys.all("c1"), {
        messages: [message("m-user", "user", "hello there"), message("m-assistant", "assistant", "Hi!")],
        total: 2,
      }),
    );

    expect(await screen.findByText("Hi!")).toBeTruthy();
    expect(screen.getByText("hello there")).toBeTruthy();
    const likeButtons = await screen.findAllByRole("button", { name: "Like this response" });
    expect(likeButtons.length).toBe(1);
  });
});

describe("voice dictation composer integration", () => {
  it("replaces the textarea visually with the waveform while listening and restores the draft", async () => {
    vi.stubGlobal("requestAnimationFrame", vi.fn(() => 1));
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    const fetchMock = stubFetch((url) => {
      if (url.includes("/messages")) {
        return Promise.resolve(Response.json({ messages: [], total: 0 }));
      }
      if (url.includes("/c1")) {
        return Promise.resolve(
          Response.json({
            id: "c1",
            user_id: "u1",
            title: "First",
            is_archived: false,
            created_at: "2026-01-01T00:00:00Z",
            updated_at: "2026-01-01T00:00:00Z",
          }),
        );
      }
      return Promise.resolve(Response.json({ messages: [], total: 0 }));
    });
    const { rerenderChat } = renderChat("c1", (qc) =>
      qc.setQueryData(messageKeys.all("c1"), { messages: [], total: 0 }),
    );

    const textarea = screen.getByLabelText(
      "Message AgentOS",
    ) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: "Draft stays here" } });
    await waitFor(() => expect(textarea.value).toBe("Draft stays here"));
    expect(
      screen.queryByRole("group", { name: "Voice recording waveform" }),
    ).toBeNull();

    const analyser = {
      fftSize: 512,
      smoothingTimeConstant: 0.75,
      frequencyBinCount: 128,
      context: { sampleRate: 48000 },
      connect: vi.fn(),
      disconnect: vi.fn(),
      getByteFrequencyData: vi.fn((data: Uint8Array) => data.fill(0)),
    } as unknown as AnalyserNode;
    voiceMock.controller = {
      ...createVoiceController(),
      status: "listening",
      language: "auto",
      activeLanguage: "en",
      detectionStatus: "detecting",
      analyser,
      isBusy: true,
    };
    rerenderChat("c1");

    const waveform = await screen.findByRole("group", {
      name: "Voice recording waveform",
    });
    expect(waveform.parentElement?.parentElement?.contains(textarea)).toBe(true);
    expect(waveform.querySelectorAll("[data-waveform-bar]")).toHaveLength(36);
    expect(textarea.value).toBe("Draft stays here");
    expect(textarea.className).toContain("invisible");
    expect(textarea.getAttribute("aria-hidden")).toBe("true");
    expect(screen.queryByText("Speak now...")).toBeNull();
    expect(screen.getByText("Detecting language...")).toBeTruthy();
    expect(screen.getByText("Active model: English")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Stop voice dictation" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancel voice dictation" })).toBeTruthy();
    expect(screen.getByLabelText("Send message")).toHaveProperty("disabled", true);

    voiceMock.controller = createVoiceController();
    rerenderChat("c1");
    await waitFor(() =>
      expect(
        screen.queryByRole("group", { name: "Voice recording waveform" }),
      ).toBeNull(),
    );
    expect(textarea.className).not.toContain("invisible");
    expect(textarea.getAttribute("aria-hidden")).toBeNull();
    expect(textarea.value).toBe("Draft stays here");
    expect(mocks.start).not.toHaveBeenCalled();
    expect(
      fetchMock.mock.calls.some(([url]) =>
        String(url).includes("/api/agent-protocol"),
      ),
    ).toBe(false);
  });

  it("preserves the draft, can insert at the cursor, and never auto-sends", async () => {
    const fetchMock = stubFetch((url) => {
      if (url.includes("/messages")) {
        return Promise.resolve(Response.json({ messages: [], total: 0 }));
      }
      if (url.includes("/c1")) {
        return Promise.resolve(
          Response.json({
            id: "c1",
            user_id: "u1",
            title: "First",
            is_archived: false,
            created_at: "2026-01-01T00:00:00Z",
            updated_at: "2026-01-01T00:00:00Z",
          }),
        );
      }
      return Promise.resolve(Response.json({ messages: [], total: 0 }));
    });
    renderChat("c1", (qc) =>
      qc.setQueryData(messageKeys.all("c1"), { messages: [], total: 0 }),
    );

    const textarea = screen.getByLabelText("Message AgentOS") as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: "Hello world" } });
    await waitFor(() => expect(textarea.value).toBe("Hello world"));
    textarea.setSelectionRange(6, 6);

    act(() => {
      voiceMock.options?.onBeforeStart?.();
      voiceMock.options?.onFinalTranscript?.("there");
    });

    expect(textarea.value).toBe("Hello there world");
    expect(mocks.start).not.toHaveBeenCalled();
    expect(
      fetchMock.mock.calls.some(([url]) =>
        String(url).includes("/api/agent-protocol"),
      ),
    ).toBe(false);

    fireEvent.click(screen.getByLabelText("Send message"));
    await waitFor(() =>
      expect(mocks.start).toHaveBeenCalledWith("c1", "Hello there world"),
    );
  });
});
