"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { cancelRun, startRun } from "../api/agent-protocol.api";
import {
  applyAgentProtocolEvent,
  createInitialAgentRunState,
  getProtocolEventIdentity,
  parseAgentProtocolFrame,
  startAgentRunState,
} from "../lib/agent-events";
import { readSseFrames } from "../lib/sse";
import type {
  AgentRunState,
  AgentRunStatus,
} from "../types/agent-protocol.types";

export interface RunCompletion {
  runId: string;
  status: "completed" | "interrupted";
}

interface DeferredCancellation {
  resolve: () => void;
  reject: (error: Error) => void;
}

function isActiveStatus(status: AgentRunStatus): boolean {
  return status === "starting" || status === "streaming";
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "The agent run failed.";
}

export function useAgentRun() {
  const [state, setState] = useState(createInitialAgentRunState);
  const [selectedConversationId, setSelectedConversationId] = useState<
    string | undefined
  >();
  const stateRef = useRef(state);
  const selectedConversationRef = useRef<string | undefined>(undefined);
  const controllerRef = useRef<AbortController | null>(null);
  const activeThreadIdRef = useRef<string | null>(null);
  const activeRunIdRef = useRef<string | null>(null);
  const cancelWhenStartedRef = useRef(false);
  const deferredCancellationRef = useRef<DeferredCancellation | null>(null);
  const generationRef = useRef(0);

  const updateState = useCallback(
    (update: (current: AgentRunState) => AgentRunState) => {
      const nextState = update(stateRef.current);
      stateRef.current = nextState;
      setState(nextState);
      return nextState;
    },
    [],
  );

  const closeActiveRun = useCallback((requestCancellation: boolean) => {
    const threadId = activeThreadIdRef.current;
    const runId = activeRunIdRef.current;
    const currentState = stateRef.current;
    const controller = controllerRef.current;
    const pendingStart =
      threadId !== null && runId === null && controller !== null;

    generationRef.current += 1;

    if (
      requestCancellation &&
      threadId &&
      runId &&
      isActiveStatus(currentState.status) &&
      !currentState.cancelRequested
    ) {
      void cancelRun(threadId, runId).catch((error: unknown) => {
        toast.error(`Could not interrupt the previous run: ${errorMessage(error)}`);
      });
    }
    cancelWhenStartedRef.current = false;
    deferredCancellationRef.current?.reject(
      new Error("The conversation changed before the run could be interrupted."),
    );
    deferredCancellationRef.current = null;

    if (!pendingStart) {
      controller?.abort();
      if (controllerRef.current === controller) controllerRef.current = null;
      activeThreadIdRef.current = null;
      activeRunIdRef.current = null;
    }
  }, []);

  const selectConversation = useCallback(
    (conversationId?: string) => {
      if (selectedConversationRef.current === conversationId) return;

      closeActiveRun(true);
      selectedConversationRef.current = conversationId;
      setSelectedConversationId(conversationId);
      updateState(() => createInitialAgentRunState(conversationId ?? null));
    },
    [closeActiveRun, updateState],
  );

  useEffect(
    () => () => {
      closeActiveRun(true);
    },
    [closeActiveRun],
  );

  const start = useCallback(
    async (
      threadId: string,
      message: string,
    ): Promise<RunCompletion | null> => {
      if (
        activeThreadIdRef.current &&
        isActiveStatus(stateRef.current.status)
      ) {
        throw new Error("An agent run is already active.");
      }

      if (selectedConversationRef.current !== threadId) {
        selectConversation(threadId);
      }

      const controller = new AbortController();
      const generation = generationRef.current + 1;
      generationRef.current = generation;
      cancelWhenStartedRef.current = false;
      controllerRef.current = controller;
      activeThreadIdRef.current = threadId;
      activeRunIdRef.current = null;
      updateState((current) => startAgentRunState(current, threadId));

      let runId: string | null = null;
      let terminalStatus: "completed" | "failed" | "interrupted" | null = null;

      try {
        const runResponse = await startRun(threadId, message, controller.signal);
        runId = runResponse.result.runId;

        if (generation !== generationRef.current) {
          cancelWhenStartedRef.current = false;
          await cancelRun(threadId, runId).catch((error: unknown) => {
            toast.error(`Could not interrupt the previous run: ${errorMessage(error)}`);
          });
          return null;
        }

        activeRunIdRef.current = runId;
        if (cancelWhenStartedRef.current) {
          cancelWhenStartedRef.current = false;
          const deferredCancellation = deferredCancellationRef.current;
          try {
            await cancelRun(threadId, runId);
            deferredCancellation?.resolve();
          } catch (error) {
            updateState((current) => ({
              ...current,
              cancelRequested: false,
              error: errorMessage(error),
            }));
            deferredCancellation?.reject(
              error instanceof Error ? error : new Error(errorMessage(error)),
            );
          } finally {
            if (deferredCancellationRef.current === deferredCancellation) {
              deferredCancellationRef.current = null;
            }
          }
        }

        if (generation !== generationRef.current) return null;

        updateState((current) => ({
          ...current,
          runId,
          status: "streaming",
        }));

        const response = await fetch(
          `/api/agent-protocol/threads/${encodeURIComponent(threadId)}/runs/${encodeURIComponent(runId)}/events?since=0`,
          {
            headers: { Accept: "text/event-stream" },
            cache: "no-store",
            signal: controller.signal,
          },
        );

        if (!response.ok) {
          throw await responseError(response);
        }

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

        const seenEvents = new Set<string>();
        let activeMessageId: string | null = null;

        for await (const frame of readSseFrames(response.body)) {
          if (generation !== generationRef.current) return null;

          const event = parseAgentProtocolFrame(frame);
          const identity = getProtocolEventIdentity(event, frame);
          if (identity && seenEvents.has(identity)) continue;
          if (identity) seenEvents.add(identity);

          const result = applyAgentProtocolEvent(
            stateRef.current,
            event,
            runId,
            activeMessageId,
          );
          activeMessageId = result.activeMessageId;
          updateState(() => result.state);

          if (result.terminalStatus) {
            terminalStatus = result.terminalStatus;
            break;
          }
        }

        if (generation !== generationRef.current) return null;
        if (!terminalStatus) {
          throw new Error(
            "The event stream ended before AgentOS reported a terminal run status.",
          );
        }

        if (terminalStatus === "failed") {
          throw new Error(
            stateRef.current.error ?? "The agent run failed.",
          );
        }

        return { runId, status: terminalStatus };
      } catch (error) {
        if (controller.signal.aborted || generation !== generationRef.current) {
          return null;
        }

        deferredCancellationRef.current?.reject(
          error instanceof Error ? error : new Error(errorMessage(error)),
        );
        deferredCancellationRef.current = null;
        cancelWhenStartedRef.current = false;

        if (runId && !terminalStatus && !stateRef.current.cancelRequested) {
          updateState((current) => ({ ...current, cancelRequested: true }));
          try {
            await cancelRun(threadId, runId);
          } catch (cancelError) {
            toast.error(
              `Could not stop the run after the stream failed: ${errorMessage(cancelError)}`,
            );
          }
        }

        if (controller.signal.aborted || generation !== generationRef.current) {
          return null;
        }

        const messageText = errorMessage(error);
        updateState((current) => ({
          ...current,
          runId,
          status: "failed",
          error: messageText,
          cancelRequested: false,
        }));
        throw error instanceof Error ? error : new Error(messageText);
      } finally {
        controller.abort();
        if (controllerRef.current === controller) {
          controllerRef.current = null;
          activeThreadIdRef.current = null;
          activeRunIdRef.current = null;
        }
        if (generation === generationRef.current) {
          cancelWhenStartedRef.current = false;
        }
      }
    },
    [selectConversation, updateState],
  );

  const cancelActiveRun = useCallback(async () => {
    const threadId = activeThreadIdRef.current;
    const runId = activeRunIdRef.current;
    const currentState = stateRef.current;

    if (
      !threadId ||
      !isActiveStatus(currentState.status) ||
      currentState.cancelRequested
    ) {
      return false;
    }

    updateState((current) => ({ ...current, cancelRequested: true }));

    if (!runId) {
      cancelWhenStartedRef.current = true;
      return new Promise<boolean>((resolve, reject) => {
        deferredCancellationRef.current = {
          resolve: () => resolve(true),
          reject,
        };
      });
    }

    try {
      await cancelRun(threadId, runId);
      return true;
    } catch (error) {
      updateState((current) =>
        isActiveStatus(current.status)
          ? {
              ...current,
              cancelRequested: false,
              error: errorMessage(error),
            }
          : current,
      );
      throw error;
    }
  }, [updateState]);

  const clearMessagesForRun = useCallback(
    (runId: string) => {
      updateState((current) => ({
        ...current,
        messages: current.messages.filter((message) => message.runId !== runId),
      }));
    },
    [updateState],
  );

  return {
    state,
    selectedConversationId,
    selectConversation,
    start,
    cancelActiveRun,
    clearMessagesForRun,
  };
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
