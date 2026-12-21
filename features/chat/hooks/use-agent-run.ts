"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { getRecentRuns } from "@/features/runs/api/runs.api";
import type { RecentRun, RunStatus } from "@/features/runs/types/runs.types";
import {
  cancelRun,
  resolveApproval as resolveToolApproval,
  startRun,
} from "../api/agent-protocol.api";
import {
  applyAgentProtocolEvent,
  createInitialAgentRunState,
  parseAgentProtocolFrame,
  shouldApplyProtocolEvent,
  startAgentRunState,
} from "../lib/agent-events";
import {
  getConversationRunState,
  getLatestConversationRun,
  updateConversationRunState,
} from "../lib/agent-run-state";
import { readSseFrames } from "../lib/sse";
import type {
  AgentRunState,
  AgentRunStatus,
  ApprovalDecision,
  ToolApprovalStatus,
} from "../types/agent-protocol.types";

export interface RunCompletion {
  runId: string;
  status: "completed" | "interrupted";
}

interface RunSession {
  threadId: string;
  runId: string | null;
  controller: AbortController;
  seenEvents: Set<string>;
  activeMessageId: string | null;
  cancelWhenStarted: boolean;
}

function isActiveStatus(status: AgentRunStatus): boolean {
  return (
    status === "starting" ||
    status === "streaming" ||
    status === "waiting_approval"
  );
}

function isTerminalStatus(
  status: AgentRunStatus,
): status is "completed" | "failed" | "interrupted" {
  return (
    status === "completed" ||
    status === "failed" ||
    status === "interrupted"
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "The agent run failed.";
}

function protocolStatus(status: RunStatus): AgentRunStatus {
  switch (status) {
    case "pending":
      return "starting";
    case "running":
      return "streaming";
    case "waiting_approval":
      return "waiting_approval";
    case "completed":
      return "completed";
    case "failed":
      return "failed";
    case "cancelled":
      return "interrupted";
  }
}

function waitForRetry(delay: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("The operation was aborted.", "AbortError"));
      return;
    }

    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, delay);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("The operation was aborted.", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

async function responseError(response: Response): Promise<Error> {
  const body = await response.text();
  if (body) {
    try {
      const payload: unknown = JSON.parse(body);
      if (
        typeof payload === "object" &&
        payload !== null &&
        "detail" in payload &&
        typeof payload.detail === "string"
      ) {
        return new Error(payload.detail);
      }
      if (
        typeof payload === "object" &&
        payload !== null &&
        "message" in payload &&
        typeof payload.message === "string"
      ) {
        return new Error(payload.message);
      }
    } catch {
      return new Error(body);
    }
  }
  return new Error(`Could not connect to AgentOS (HTTP ${response.status}).`);
}

export function useAgentRun() {
  const [statesByConversation, setStatesByConversation] = useState<
    Record<string, AgentRunState>
  >({});
  const [selectedConversationId, setSelectedConversationId] = useState<
    string | undefined
  >();
  const statesRef = useRef(statesByConversation);
  const selectedConversationRef = useRef<string | undefined>(undefined);
  const sessionsRef = useRef(new Map<string, RunSession>());
  const restoringRef = useRef(new Set<string>());
  const seenEventsByRunRef = useRef(new Map<string, Set<string>>());

  const updateState = useCallback(
    (
      conversationId: string,
      update: (current: AgentRunState) => AgentRunState,
    ) => {
      const nextStates = updateConversationRunState(
        statesRef.current,
        conversationId,
        createInitialAgentRunState(conversationId),
        update,
      );
      statesRef.current = nextStates;
      setStatesByConversation(nextStates);
      return nextStates[conversationId];
    },
    [],
  );

  const consumeRunEvents = useCallback(
    async (
      session: RunSession,
      runId: string,
      persistedStatus?: AgentRunStatus,
    ): Promise<AgentRunStatus | null> => {
      let lastError: Error | null = null;

      for (let attempt = 0; attempt < 5; attempt += 1) {
        if (session.controller.signal.aborted) return null;

        try {
          const current = statesRef.current[session.threadId];
          const since = current?.lastEventSeq ?? 0;
          const response = await fetch(
            `/api/agent-protocol/threads/${encodeURIComponent(session.threadId)}/runs/${encodeURIComponent(runId)}/events?since=${since}`,
            {
              headers: { Accept: "text/event-stream" },
              cache: "no-store",
              signal: session.controller.signal,
            },
          );

          if (!response.ok) throw await responseError(response);

          const contentType = response.headers.get("content-type");
          if (
            contentType &&
            !contentType.toLowerCase().includes("text/event-stream")
          ) {
            throw new Error(
              `AgentOS returned an unexpected event stream content type: ${contentType}`,
            );
          }
          if (!response.body) {
            throw new Error("AgentOS returned an empty event stream.");
          }

          for await (const frame of readSseFrames(response.body)) {
            if (session.controller.signal.aborted) return null;

            const event = parseAgentProtocolFrame(frame);
            const currentState =
              getConversationRunState(statesRef.current, session.threadId) ??
              createInitialAgentRunState(session.threadId);
            if (
              !shouldApplyProtocolEvent(
                event,
                frame,
                currentState.lastEventSeq,
                session.seenEvents,
              )
            ) {
              continue;
            }

            const result = applyAgentProtocolEvent(
              currentState,
              event,
              runId,
              session.activeMessageId,
            );
            session.activeMessageId = result.activeMessageId;
            updateState(session.threadId, () => ({
              ...result.state,
              lastEventSeq:
                typeof event.seq === "number"
                  ? Math.max(currentState.lastEventSeq ?? event.seq, event.seq)
                  : currentState.lastEventSeq,
            }));

            if (result.terminalStatus) return result.terminalStatus;
          }

          const latest = statesRef.current[session.threadId];
          if (latest && isTerminalStatus(latest.status)) return latest.status;
          lastError = new Error(
            "The event stream ended before AgentOS reported a terminal run status.",
          );
        } catch (error) {
          if (session.controller.signal.aborted) return null;
          lastError =
            error instanceof Error ? error : new Error(errorMessage(error));
        }

        if (attempt < 4) {
          try {
            await waitForRetry(
              Math.min(500 * 2 ** attempt, 4000),
              session.controller.signal,
            );
          } catch {
            if (session.controller.signal.aborted) return null;
          }
        }
      }

      if (persistedStatus && isTerminalStatus(persistedStatus)) return null;
      throw lastError ?? new Error("Could not reconnect to the agent event stream.");
    },
    [updateState],
  );

  const connectExistingRun = useCallback(
    async (conversationId: string, run: RecentRun) => {
      if (sessionsRef.current.has(conversationId)) return;

      const status = protocolStatus(run.status);
      const session: RunSession = {
        threadId: conversationId,
        runId: run.id,
        controller: new AbortController(),
        seenEvents: seenEventsByRunRef.current.get(run.id) ?? new Set<string>(),
        activeMessageId: null,
        cancelWhenStarted: false,
      };
      seenEventsByRunRef.current.set(run.id, session.seenEvents);
      sessionsRef.current.set(conversationId, session);

      updateState(conversationId, (current) => ({
        ...current,
        conversationId,
        runId: run.id,
        status,
        error: run.error,
        cancelRequested: false,
        activities: [],
        approvals: [],
        messages: [],
        lastEventSeq: null,
      }));

      try {
        const terminalStatus = await consumeRunEvents(session, run.id, status);
        if (terminalStatus === "failed") {
          updateState(conversationId, (current) => ({
            ...current,
            status: "failed",
            error: current.error ?? run.error ?? "The agent run failed.",
            cancelRequested: false,
          }));
        } else if (
          terminalStatus === "completed" ||
          terminalStatus === "interrupted"
        ) {
          updateState(conversationId, (current) => ({
            ...current,
            status: terminalStatus,
            error: null,
            cancelRequested: false,
          }));
        } else if (isTerminalStatus(status)) {
          updateState(conversationId, (current) => ({
            ...current,
            status,
            error: status === "failed" ? run.error : null,
            cancelRequested: false,
          }));
        }
      } catch (error) {
        if (!session.controller.signal.aborted) {
          updateState(conversationId, (current) => ({
            ...current,
            error: errorMessage(error),
          }));
          toast.error(
            `Could not reconnect to this conversation's run: ${errorMessage(error)}`,
          );
        }
      } finally {
        if (sessionsRef.current.get(conversationId) === session) {
          sessionsRef.current.delete(conversationId);
        }
        session.controller.abort();
      }
    },
    [consumeRunEvents, updateState],
  );

  const restoreConversation = useCallback(
    async (conversationId: string) => {
      if (
        sessionsRef.current.has(conversationId) ||
        restoringRef.current.has(conversationId)
      ) {
        return;
      }

      const current = statesRef.current[conversationId];
      if (current?.runId && isTerminalStatus(current.status)) return;

      if (current?.runId && isActiveStatus(current.status)) {
        const session: RunSession = {
          threadId: conversationId,
          runId: current.runId,
          controller: new AbortController(),
          seenEvents:
            seenEventsByRunRef.current.get(current.runId) ?? new Set<string>(),
          activeMessageId: current.messages.at(-1)?.id ?? null,
          cancelWhenStarted: false,
        };
        seenEventsByRunRef.current.set(current.runId, session.seenEvents);
        sessionsRef.current.set(conversationId, session);
        try {
          const status = await consumeRunEvents(session, current.runId);
          if (status && isTerminalStatus(status)) {
            updateState(conversationId, (latest) => ({
              ...latest,
              status,
              cancelRequested: false,
            }));
          }
        } catch (error) {
          if (!session.controller.signal.aborted) {
            updateState(conversationId, (latest) => ({
              ...latest,
              error: errorMessage(error),
            }));
            toast.error(`Could not reconnect to this conversation's run: ${errorMessage(error)}`);
          }
        } finally {
          if (sessionsRef.current.get(conversationId) === session) {
            sessionsRef.current.delete(conversationId);
          }
          session.controller.abort();
        }
        return;
      }

      restoringRef.current.add(conversationId);
      try {
        const { runs } = await getRecentRuns(50);
        if (
          sessionsRef.current.has(conversationId) ||
          statesRef.current[conversationId]?.runId
        ) {
          return;
        }

        const run = getLatestConversationRun(runs, conversationId);
        if (run) await connectExistingRun(conversationId, run);
      } catch (error) {
        toast.error(
          `Could not restore this conversation's run: ${errorMessage(error)}`,
        );
      } finally {
        restoringRef.current.delete(conversationId);
      }
    },
    [connectExistingRun, consumeRunEvents, updateState],
  );

  const selectConversation = useCallback(
    (conversationId?: string) => {
      if (selectedConversationRef.current === conversationId) return;

      selectedConversationRef.current = conversationId;
      setSelectedConversationId(conversationId);
      if (conversationId) void restoreConversation(conversationId);
    },
    [restoreConversation],
  );

  useEffect(
    () => () => {
      for (const session of sessionsRef.current.values()) {
        session.controller.abort();
      }
      sessionsRef.current.clear();
    },
    [],
  );

  const start = useCallback(
    async (
      threadId: string,
      message: string,
    ): Promise<RunCompletion | null> => {
      const existingSession = sessionsRef.current.get(threadId);
      if (
        existingSession ||
        isActiveStatus(
          statesRef.current[threadId]?.status ??
            createInitialAgentRunState(threadId).status,
        )
      ) {
        throw new Error("An agent run is already active in this conversation.");
      }

      if (selectedConversationRef.current !== threadId) {
        selectConversation(threadId);
      }

      const session: RunSession = {
        threadId,
        runId: null,
        controller: new AbortController(),
        seenEvents: new Set(),
        activeMessageId: null,
        cancelWhenStarted: false,
      };
      sessionsRef.current.set(threadId, session);
      updateState(threadId, (current) => startAgentRunState(current, threadId));

      try {
        const runResponse = await startRun(
          threadId,
          message,
          session.controller.signal,
        );
        const runId = runResponse.result.runId;
        session.runId = runId;
        session.seenEvents =
          seenEventsByRunRef.current.get(runId) ?? session.seenEvents;
        seenEventsByRunRef.current.set(runId, session.seenEvents);
        updateState(threadId, (current) => ({
          ...current,
          runId,
          status: "streaming",
        }));

        if (session.cancelWhenStarted) {
          session.cancelWhenStarted = false;
          await cancelRun(threadId, runId);
        }

        const terminalStatus = await consumeRunEvents(session, runId);
        if (terminalStatus === "failed") {
          const error = statesRef.current[threadId]?.error;
          throw new Error(error ?? "The agent run failed.");
        }
        if (
          terminalStatus === "completed" ||
          terminalStatus === "interrupted"
        ) {
          return { runId, status: terminalStatus };
        }
        return null;
      } catch (error) {
        if (session.controller.signal.aborted) return null;

        const messageText = errorMessage(error);
        updateState(threadId, (current) =>
          isTerminalStatus(current.status)
            ? current
            : {
                ...current,
                error: messageText,
                status: session.runId ? current.status : "failed",
                cancelRequested: false,
              },
        );
        throw error instanceof Error ? error : new Error(messageText);
      } finally {
        if (sessionsRef.current.get(threadId) === session) {
          sessionsRef.current.delete(threadId);
        }
        session.controller.abort();
      }
    },
    [consumeRunEvents, selectConversation, updateState],
  );

  const resolveApproval = useCallback(
    async (
      approvalId: string,
      decision: ApprovalDecision,
      message?: string,
    ): Promise<void> => {
      const threadId = selectedConversationRef.current;
      const current = threadId ? statesRef.current[threadId] : undefined;
      if (!threadId || !current?.runId) {
        throw new Error("There is no paused run to respond to.");
      }

      const updated = await resolveToolApproval(
        threadId,
        current.runId,
        approvalId,
        decision,
        message,
      );
      const approvalStatus = updated.status as ToolApprovalStatus;
      updateState(threadId, (state) => {
        const approvals = state.approvals.map((approval) =>
          approval.id === approvalId
            ? { ...approval, status: approvalStatus }
            : approval,
        );
        const hasPending = approvals.some(
          (approval) => approval.status === "pending",
        );
        return {
          ...state,
          approvals,
          status:
            state.status === "waiting_approval" && !hasPending
              ? "streaming"
              : state.status,
        };
      });
    },
    [updateState],
  );

  const cancelActiveRun = useCallback(async () => {
    const threadId = selectedConversationRef.current;
    if (!threadId) return false;

    const session = sessionsRef.current.get(threadId);
    const current = statesRef.current[threadId];
    if (!current || !isActiveStatus(current.status) || current.cancelRequested) {
      return false;
    }
    if (!current.runId && !session) return false;

    updateState(threadId, (state) => ({ ...state, cancelRequested: true }));
    if (!current.runId) {
      if (!session) return false;
      session.cancelWhenStarted = true;
      return true;
    }

    try {
      await cancelRun(threadId, current.runId);
      return true;
    } catch (error) {
      updateState(threadId, (state) =>
        isActiveStatus(state.status)
          ? {
              ...state,
              cancelRequested: false,
              error: errorMessage(error),
            }
          : state,
      );
      throw error;
    }
  }, [updateState]);

  const state =
    (selectedConversationId
      ? statesByConversation[selectedConversationId]
      : undefined) ??
    createInitialAgentRunState(selectedConversationId ?? null);
  return {
    state,
    selectedConversationId,
    selectConversation,
    start,
    cancelActiveRun,
    resolveApproval,
  };
}
