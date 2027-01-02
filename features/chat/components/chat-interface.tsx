"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowUp,
  Check,
  Code2,
  Copy,
  MessageSquare,
  Search,
  Sparkles,
  Workflow,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  conversationKeys,
  useConversation,
  useCreateConversation,
} from "@/features/conversations/hooks/use-conversations";
import {
  getConversationMessages,
} from "@/features/conversations/api/conversations.api";
import type { ConversationMessage } from "@/features/conversations/types/conversations.types";
import {
  messageKeys,
  useConversationMessages,
} from "../hooks/use-messages";
import { useChatRuntime } from "../contexts/chat-runtime-context";
import { MessageContent } from "./message-content";
import { AssistantFeedback } from "./assistant-feedback";
import { MessageUsage } from "./message-usage";
import { AgentActivityTimeline } from "./agent-activity-timeline";
import { ToolApprovalCard } from "./tool-approval-card";
import {
  VoiceDictationButton,
  VoiceDictationPreview,
  VoiceLanguageSelector,
} from "./voice-dictation-button";
import { VoiceRecordingWaveform } from "./voice-recording-waveform";
import { useVoiceDictation } from "../hooks/use-voice-dictation";
import { insertTranscriptIntoDraft } from "../lib/tinyasr-protocol";
import type {
  ApprovalDecision,
} from "../types/agent-protocol.types";

const suggestions = [
  {
    title: "Research a topic",
    description: "Explore a topic and create a detailed research report.",
    prompt:
      "Research the latest developments in Agentic AI and prepare a detailed report.",
    icon: Search,
  },
  {
    title: "Build something",
    description: "Help me design and build a software solution.",
    prompt: "Help me design and build a production-ready software application.",
    icon: Code2,
  },
  {
    title: "Automate a workflow",
    description: "Create an intelligent workflow using multiple AI agents.",
    prompt: "Help me automate a business workflow using multiple AI agents.",
    icon: Workflow,
  },
  {
    title: "Start a conversation",
    description: "Ask a question or brainstorm a new idea.",
    prompt:
      "I want to brainstorm a new idea. Help me explore some possibilities.",
    icon: MessageSquare,
  },
];

interface ChatInterfaceProps {
  conversationId?: string;
}

export const ChatInterface = ({ conversationId }: ChatInterfaceProps) => {
  const [input, setInput] = useState("");
  const [provisionalThreadId, setProvisionalThreadId] = useState<string | null>(
    null,
  );
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const router = useRouter();
  const queryClient = useQueryClient();
  const runtime = useChatRuntime();
  const selectConversation = runtime.run.selectConversation;
  const setConversationTitle = runtime.setConversationTitle;
  const reconcilePendingUserMessages = runtime.reconcilePendingUserMessages;
  const createConversationMutation = useCreateConversation();
  const {
    data: messageHistory,
    isPending: isMessagesPending,
    isError: isMessagesError,
  } = useConversationMessages(conversationId);
  const {
    data: conversation,
    isPending: isConversationPending,
    isError: isConversationError,
  } = useConversation(conversationId ?? "");
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const composerInputRef = useRef<HTMLTextAreaElement>(null);
  const dictationAnchorRef = useRef<{
    start: number;
    end: number;
  } | null>(null);
  const shouldAutoScrollRef = useRef(true);
  const copiedResetTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const voice = useVoiceDictation({
    onBeforeStart: () => {
      const textarea = composerInputRef.current;
      dictationAnchorRef.current = textarea
        ? { start: textarea.selectionStart, end: textarea.selectionEnd }
        : null;
    },
    onFinalTranscript: (transcript) => {
      const anchor = dictationAnchorRef.current;
      dictationAnchorRef.current = null;
      setInput((current) =>
        insertTranscriptIntoDraft(current, transcript, anchor ?? undefined),
      );
    },
  });

  const viewedConversationId =
    conversationId ??
    runtime.run.selectedConversationId ??
    provisionalThreadId ??
    undefined;
  const isLoadingConversation = Boolean(
    conversationId && (isMessagesPending || isConversationPending),
  );
  const historyMessages = messageHistory?.messages ?? [];
  const pendingMessages = runtime.pendingUserMessages.filter(
    (message) => message.conversationId === viewedConversationId,
  );
  const streamedMessages =
    runtime.run.state.conversationId === viewedConversationId
      ? runtime.run.state.messages.filter(
          (streamedMessage) =>
            !historyMessages.some(
              (historyMessage) =>
                historyMessage.role === "assistant" &&
                historyMessage.content === streamedMessage.content,
            ),
        )
      : [];
  const messages = [
    ...historyMessages.map((message) => ({
      id: message.id,
      role: message.role,
      content: message.content,
      persisted: true,
    })),
    ...pendingMessages.map((message) => ({
      id: message.id,
      role: "user" as const,
      content: message.content,
      persisted: false,
    })),
    ...streamedMessages.map((message) => ({
      id: message.id,
      role: message.role,
      content: message.content,
      persisted: false,
    })),
  ];
  const lastMessageContent = messages.at(-1)?.content;
  const latestPersistedAssistantId = [...historyMessages]
    .reverse()
    .find((message) => message.role === "assistant")?.id;

  const isActiveRun =
    runtime.run.state.conversationId === viewedConversationId &&
    (runtime.run.state.status === "starting" ||
      runtime.run.state.status === "streaming" ||
      runtime.run.state.status === "waiting_approval");

  useEffect(() => {
    selectConversation(conversationId);
  }, [conversationId, selectConversation]);

  useEffect(() => {
    setConversationTitle(conversationId ? conversation?.title ?? null : null);
  }, [conversationId, conversation?.title, setConversationTitle]);

  useEffect(() => {
    if (conversationId && messageHistory?.messages) {
      reconcilePendingUserMessages(
        conversationId,
        messageHistory.messages,
      );
    }
  }, [
    conversationId,
    messageHistory?.messages,
    reconcilePendingUserMessages,
  ]);

  useEffect(() => {
    shouldAutoScrollRef.current = true;
  }, [conversationId]);

  useEffect(
    () => () => {
      if (copiedResetTimeoutRef.current) {
        clearTimeout(copiedResetTimeoutRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    const container = messagesContainerRef.current;
    if (!container || !shouldAutoScrollRef.current) return;

    const frame = requestAnimationFrame(() => {
      container.scrollTop = container.scrollHeight;
    });

    return () => cancelAnimationFrame(frame);
  }, [conversationId, messages.length, lastMessageContent]);

  async function refreshHistory(threadId: string): Promise<ConversationMessage[]> {
    const history = await queryClient.fetchQuery({
      queryKey: messageKeys.all(threadId),
      queryFn: () => getConversationMessages(threadId),
      staleTime: 0,
    });

    reconcilePendingUserMessages(threadId, history.messages);
    return history.messages;
  }

  async function handleSend() {
    const content = input.trim();
    if (!content || createConversationMutation.isPending || isActiveRun) {
      return;
    }

    setInput("");
    let targetConversationId = conversationId;

    try {
      if (!targetConversationId) {
        // Optimistic bubble under a provisional id first; retarget it to the
        // real thread before the route change remounts this component, so
        // the message survives the remount via the runtime provider.
        const provisionalId = provisionalThreadId ?? crypto.randomUUID();
        if (!provisionalThreadId) {
          setProvisionalThreadId(provisionalId);
          runtime.addPendingUserMessage(provisionalId, content, 0);
        } else {
          const pending = runtime.pendingUserMessages.find(
            (message) => message.conversationId === provisionalId,
          );
          if (pending && pending.content !== content) {
            runtime.updatePendingUserMessageContent(pending.id, content);
          }
        }
        const created = await createConversationMutation.mutateAsync({
          title: content.slice(0, 60),
        });
        targetConversationId = created.id;
        runtime.retargetPendingUserMessages(provisionalId, targetConversationId);
        setProvisionalThreadId(null);
        selectConversation(targetConversationId);
        setConversationTitle(created.title);
        router.replace(`/chat/${targetConversationId}`);
      } else {
        selectConversation(targetConversationId);
        const baselineCount = historyMessages.filter(
          (message) => message.role === "user" && message.content === content,
        ).length;
        runtime.addPendingUserMessage(targetConversationId, content, baselineCount, {
          baselinePending: isMessagesPending,
        });
      }

      await runtime.run.start(targetConversationId, content);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to send message.",
      );
      // Restore the text so the preserved bubble can be retried as-is.
      setInput((current) => (current.trim() ? current : content));
    }

    if (targetConversationId) {
      try {
        await refreshHistory(targetConversationId);
        await queryClient.invalidateQueries({
          queryKey: conversationKeys.all,
        });
      } catch (refreshError) {
        toast.error(
          refreshError instanceof Error
            ? `Could not refresh conversation history: ${refreshError.message}`
            : "Could not refresh conversation history.",
        );
      }
    }

  }

  async function handleCancelRun() {
    try {
      await runtime.run.cancelActiveRun();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not interrupt the run.",
      );
    }
  }

  async function handleResolveApproval(
    approvalId: string,
    decision: ApprovalDecision,
    message?: string,
  ) {
    try {
      await runtime.run.resolveApproval(approvalId, decision, message);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not respond to the approval request.",
      );
      throw error;
    }
  }

  async function handleCopyMessage(messageId: string, content: string) {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedMessageId(messageId);
      if (copiedResetTimeoutRef.current) {
        clearTimeout(copiedResetTimeoutRef.current);
      }
      copiedResetTimeoutRef.current = setTimeout(() => {
        setCopiedMessageId((currentId) =>
          currentId === messageId ? null : currentId,
        );
        copiedResetTimeoutRef.current = null;
      }, 1500);
      toast.success("Message copied.");
    } catch {
      toast.error("Could not copy message.");
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  }

  function handleMessagesScroll() {
    const container = messagesContainerRef.current;
    if (!container) return;

    shouldAutoScrollRef.current =
      container.scrollHeight - container.scrollTop - container.clientHeight < 96;
  }

  const runState =
    runtime.run.state.conversationId === viewedConversationId
      ? runtime.run.state
      : null;
  const streamingAssistantMessageId =
    runState?.status === "streaming" && runState.runId
      ? runState.messages
          .filter(
            (message) =>
              message.role === "assistant" &&
              message.runId === runState.runId,
          )
          .at(-1)?.id
      : undefined;
  const currentRunAssistantMessageId = runState?.runId
    ? runState.messages
        .filter(
          (message) =>
            message.role === "assistant" &&
            message.runId === runState.runId,
        )
        .at(-1)?.id
    : undefined;
  const lastAssistantMessageId =
    runState?.status === "completed"
      ? [...messages].reverse().find((message) => message.role === "assistant")
          ?.id
      : undefined;
  const activityMessageId =
    currentRunAssistantMessageId ?? lastAssistantMessageId;
  const pendingApprovals =
    runState?.approvals.filter((approval) => approval.status === "pending") ??
    [];
  const shouldShowActivity =
    runState &&
    (runState.activities.length > 0 ||
      runState.status === "starting" ||
      runState.status === "streaming" ||
      runState.status === "waiting_approval" ||
      runState.status === "completed" ||
      runState.status === "failed" ||
      runState.status === "interrupted");

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div
        ref={messagesContainerRef}
        onScroll={handleMessagesScroll}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        {isLoadingConversation && messages.length === 0 && (
          <div
            className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6"
            aria-busy="true"
          >
            <span className="sr-only" role="status">
              Loading conversation
            </span>
            <div className="flex justify-end">
              <Skeleton className="h-10 w-48 rounded-2xl" />
            </div>
            <div className="flex justify-start gap-3">
              <Skeleton className="size-8 shrink-0 rounded-full" />
              <div className="flex-1 space-y-2 py-1">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-1/2" />
              </div>
            </div>
          </div>
        )}

        {conversationId && (isMessagesError || isConversationError) && (
          <div
            className="py-6 text-center text-sm text-destructive"
            role="alert"
          >
            Failed to load conversation. Please retry.
          </div>
        )}

        {messages.length === 0 && !isLoadingConversation ? (
          <div className="flex flex-1 flex-col items-center justify-center px-4 py-10">
            <div className="mb-6 flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
              <Sparkles className="size-7" />
            </div>

            <h1 className="text-2xl font-semibold tracking-tight">
              Where should we start?
            </h1>

            <p className="mt-2 max-w-md text-center text-sm text-muted-foreground">
              Your intelligent workspace is ready. Ask a question, explore an
              idea, or let your AI agents handle a task.
            </p>

            <div className="mt-10 grid w-full max-w-2xl grid-cols-1 gap-3 sm:grid-cols-2">
              {suggestions.map((item) => (
                <button
                  key={item.title}
                  type="button"
                  onClick={() => setInput(item.prompt)}
                  className="flex gap-3 rounded-xl border border-border bg-card p-4 text-left transition-colors hover:bg-accent"
                >
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
                    <item.icon className="size-4" />
                  </div>

                  <div>
                    <p className="text-sm font-medium">{item.title}</p>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {item.description}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6">
            {messages.map((message) => {
              const isCopied = copiedMessageId === message.id;
              return (
                <div
                  key={message.id}
                  className={`flex gap-3 ${
                    message.role === "user" ? "justify-end" : "justify-start"
                  }`}
                >
                  {message.role === "assistant" && (
                    <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                      <Sparkles className="size-4" />
                    </div>
                  )}

                  <div
                    className={`max-w-[80%] ${
                      message.role === "user"
                        ? "rounded-2xl bg-primary px-4 py-3 text-primary-foreground"
                        : "flex-1 py-1 text-foreground"
                    }`}
                  >
                    {message.role === "assistant" && (
                      <div className="mb-2">
                        <p className="text-sm font-semibold">AgentOS</p>
                      </div>
                    )}

                    {message.role === "assistant" ? (
                      <>
                        <MessageContent content={message.content} />
                        {message.id === streamingAssistantMessageId && (
                          <span
                            className="ml-0.5 inline-block h-4 w-0.5 animate-pulse bg-current align-[-0.2em]"
                            aria-hidden="true"
                          />
                        )}
                        <div className="mt-3 flex flex-wrap items-center gap-1.5">
                          {message.persisted && (
                            <>
                              <AssistantFeedback messageId={message.id} />
                              <MessageUsage
                                messageId={message.id}
                                pollUntilAvailable={message.id === latestPersistedAssistantId}
                              />
                            </>
                          )}
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            className="group size-7 rounded-full text-muted-foreground transition-transform duration-150 hover:bg-muted hover:text-foreground active:scale-90"
                            onClick={() =>
                              void handleCopyMessage(
                                message.id,
                                message.content,
                              )
                            }
                            aria-label={
                              isCopied
                                ? "Assistant message copied"
                                : "Copy assistant message"
                            }
                            title={isCopied ? "Copied" : "Copy message"}
                          >
                            {isCopied ? (
                              <Check className="size-3.5 animate-pulse text-emerald-600" />
                            ) : (
                              <Copy className="size-3.5 transition-transform duration-150 group-hover:scale-110" />
                            )}
                          </Button>
                        </div>
                      </>
                    ) : (
                      <p className="whitespace-pre-wrap text-sm leading-7">
                        {message.content}
                      </p>
                    )}
                    {message.role === "assistant" &&
                      message.id === activityMessageId &&
                      shouldShowActivity &&
                      runState && (
                        <div className="mt-1 w-fit max-w-full">
                          <AgentActivityTimeline
                            key={`${runState.conversationId}:${runState.runId ?? "starting"}`}
                            activities={runState.activities}
                            status={runState.status}
                            cancelRequested={runState.cancelRequested}
                          />
                        </div>
                      )}
                  </div>
                </div>
              );
            })}

            {shouldShowActivity && runState && !activityMessageId && (
              <div className="flex justify-start gap-3">
                <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                  <Sparkles className="size-4" />
                </div>
                <div className="min-w-0 flex-1 py-1 text-foreground">
                  <p className="mb-2 text-sm font-semibold">AgentOS</p>
                  <AgentActivityTimeline
                    key={`${runState.conversationId}:${runState.runId ?? "starting"}`}
                    activities={runState.activities}
                    status={runState.status}
                    cancelRequested={runState.cancelRequested}
                  />
                </div>
              </div>
            )}

            {runState?.status === "failed" && runState.error && (
              <p className="text-sm text-destructive" role="alert">
                AgentOS run failed: {runState.error}
              </p>
            )}

            {runState?.status === "interrupted" && (
              <p className="text-sm text-muted-foreground" role="status">
                AgentOS run interrupted.
              </p>
            )}

          </div>
        )}
      </div>

      <div className="mx-auto w-full max-w-3xl shrink-0 px-4 pb-6">
        {pendingApprovals.length > 0 && (
          <div className="mb-3 space-y-2">
            {pendingApprovals.map((approval) => (
              <ToolApprovalCard
                key={approval.id}
                approval={approval}
                onResolve={(decision, message) =>
                  handleResolveApproval(approval.id, decision, message)
                }
              />
            ))}
          </div>
        )}

        <div className="rounded-2xl border border-border bg-card p-3 shadow-sm">
          <VoiceDictationPreview voice={voice} />
          <div className="relative">
            <textarea
              ref={composerInputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Message AgentOS..."
              rows={2}
              className={`w-full resize-none bg-transparent px-2 py-2 text-sm outline-none placeholder:text-muted-foreground ${
                voice.status === "listening"
                  ? "invisible pointer-events-none"
                  : ""
              }`}
              aria-label="Message AgentOS"
              aria-hidden={voice.status === "listening" || undefined}
              tabIndex={voice.status === "listening" ? -1 : undefined}
            />
            {voice.status === "listening" && (
              <div className="pointer-events-none absolute inset-0">
                <VoiceRecordingWaveform
                  analyser={voice.analyser}
                  language={voice.language}
                  detectionStatus={voice.detectionStatus}
                  detectedLanguage={voice.detectedLanguage}
                  activeLanguage={voice.activeLanguage}
                />
              </div>
            )}
          </div>

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Button variant="ghost" size="icon" disabled>
                <span className="text-lg">+</span>
              </Button>
              <VoiceLanguageSelector voice={voice} />
            </div>

            <div className="flex items-center gap-2">
              {isActiveRun && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void handleCancelRun()}
                  disabled={runtime.run.state.cancelRequested}
                >
                  {runtime.run.state.cancelRequested ? "Stopping..." : "Stop"}
                </Button>
              )}
              <VoiceDictationButton voice={voice} />
              <Button
                size="icon"
                onClick={() => void handleSend()}
                disabled={
                  !input.trim() ||
                  createConversationMutation.isPending ||
                  isActiveRun ||
                  voice.isBusy
                }
                aria-label="Send message"
              >
                <ArrowUp className="size-4" />
              </Button>
            </div>
          </div>
        </div>

        <p className="mt-3 text-center text-xs text-muted-foreground">
          AI can make mistakes. Review important information.
        </p>
      </div>
    </div>
  );
};
