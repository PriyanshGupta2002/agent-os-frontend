"use client";

import { useState } from "react";
import {
  Check,
  LoaderCircle,
  MessageSquare,
  ShieldAlert,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import type {
  ApprovalDecision,
  ToolApproval,
  ToolApprovalStatus,
} from "../types/agent-protocol.types";

interface ToolApprovalCardProps {
  approval: ToolApproval;
  onResolve: (
    decision: ApprovalDecision,
    message?: string,
  ) => Promise<void>;
}

const statusLabels: Record<ToolApprovalStatus, string> = {
  pending: "Waiting for approval",
  approved: "Approved",
  rejected: "Rejected",
  answered: "Answered",
  expired: "Expired",
  failed: "Failed",
  cancelled: "Cancelled",
};

const statusClasses: Record<ToolApprovalStatus, string> = {
  pending: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
  approved: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  answered: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  rejected: "bg-destructive/10 text-destructive",
  expired: "bg-muted text-muted-foreground",
  failed: "bg-destructive/10 text-destructive",
  cancelled: "bg-muted text-muted-foreground",
};

function toolLabel(name: string) {
  return name
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function providerLabel(provider: string) {
  return provider.toLowerCase() === "github"
    ? "GitHub"
    : provider === "unknown"
      ? "MCP tool"
      : provider;
}

export function ToolApprovalCard({
  approval,
  onResolve,
}: ToolApprovalCardProps) {
  const [answer, setAnswer] = useState("");
  const [submitting, setSubmitting] = useState<ApprovalDecision | null>(null);
  const isPending = approval.status === "pending";
  const canRespond = approval.allowedDecisions.includes("respond");
  const canApprove = approval.allowedDecisions.includes("approve");
  const canReject = approval.allowedDecisions.includes("reject");
  const hasArguments = Object.keys(approval.arguments).length > 0;

  async function submit(decision: ApprovalDecision, message?: string) {
    let succeeded = false;
    setSubmitting(decision);
    try {
      await onResolve(decision, message);
      succeeded = true;
    } catch {
      // The parent surfaces the error notification.
    } finally {
      setSubmitting(null);
    }
    if (succeeded && decision === "respond") {
      setAnswer("");
    }
  }

  return (
    <div
      className="rounded-2xl border border-amber-500/30 bg-card p-4 shadow-sm"
      role="group"
      aria-label={`Approval required for ${approval.toolName}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-400">
            {isPending ? (
              <ShieldAlert className="size-4" aria-hidden="true" />
            ) : (
              <Check className="size-4" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold">
              {approval.summary || `Run ${toolLabel(approval.toolName)}`}
            </p>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {providerLabel(approval.provider)}
              {approval.integrationName ? ` · ${approval.integrationName}` : ""}
              {` · ${toolLabel(approval.toolName)}`}
            </p>
          </div>
        </div>
        <span
          className={`shrink-0 rounded-full px-2 py-1 text-xs font-medium ${statusClasses[approval.status]}`}
        >
          {statusLabels[approval.status]}
        </span>
      </div>

      {hasArguments && (
        <pre className="mt-3 max-h-40 overflow-auto rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
          {JSON.stringify(approval.arguments, null, 2)}
        </pre>
      )}

      {isPending && (
        <div className="mt-3 space-y-2">
          {canRespond && (
            <div className="space-y-1.5">
              <textarea
                value={answer}
                onChange={(event) => setAnswer(event.target.value)}
                placeholder="Answer on AgentOS's behalf instead of running this tool..."
                rows={2}
                className="w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-ring"
                aria-label="Answer for the tool"
                disabled={submitting !== null}
              />
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            {canRespond && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void submit("respond", answer.trim())}
                disabled={
                  submitting !== null || answer.trim().length === 0
                }
              >
                {submitting === "respond" ? (
                  <LoaderCircle className="size-4 animate-spin" />
                ) : (
                  <MessageSquare className="size-4" />
                )}
                Send answer
              </Button>
            )}
            {canReject && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => void submit("reject")}
                disabled={submitting !== null}
              >
                {submitting === "reject" ? (
                  <LoaderCircle className="size-4 animate-spin" />
                ) : (
                  <X className="size-4" />
                )}
                Reject
              </Button>
            )}
            {canApprove && (
              <Button
                size="sm"
                onClick={() => void submit("approve")}
                disabled={submitting !== null}
              >
                {submitting === "approve" ? (
                  <LoaderCircle className="size-4 animate-spin" />
                ) : (
                  <Check className="size-4" />
                )}
                Approve
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
