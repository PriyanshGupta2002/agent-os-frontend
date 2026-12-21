"use client";

import { useId, useState } from "react";
import {
  Check,
  ChevronDown,
  CircleAlert,
  CircleStop,
  LoaderCircle,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import type {
  AgentActivity,
  AgentRunStatus,
} from "../types/agent-protocol.types";
import {
  formatActivityHistoryLabel,
  getCurrentActivityStatus,
} from "./agent-activity-status";

interface AgentActivityTimelineProps {
  activities: AgentActivity[];
  status: AgentRunStatus;
  cancelRequested: boolean;
}

function isTerminalStatus(status: AgentRunStatus) {
  return (
    status === "completed" ||
    status === "failed" ||
    status === "interrupted"
  );
}

function isRunningActivity(activity: AgentActivity) {
  return activity.status === "running" || activity.status === "started";
}

function ActivityIcon({
  activity,
  runIsActive,
}: {
  activity: AgentActivity;
  runIsActive: boolean;
}) {
  if (activity.status === "failed") {
    return <CircleAlert className="size-3 text-destructive" aria-hidden="true" />;
  }
  if (activity.status === "interrupted") {
    return (
      <CircleStop
        className="size-3 text-muted-foreground"
        aria-hidden="true"
      />
    );
  }
  if (isRunningActivity(activity) && runIsActive) {
    return (
      <LoaderCircle
        className="size-3 animate-spin text-primary"
        aria-hidden="true"
      />
    );
  }
  return (
    <Check className="size-3 text-primary" aria-hidden="true" />
  );
}

export function AgentActivityTimeline({
  activities,
  status,
  cancelRequested,
}: AgentActivityTimelineProps) {
  const [expanded, setExpanded] = useState(false);
  const historyId = useId();
  const runIsActive =
    status === "starting" ||
    status === "streaming" ||
    status === "waiting_approval";
  const statusText = getCurrentActivityStatus(
    activities,
    status,
    cancelRequested,
  );

  return (
    <div className="relative inline-flex max-w-full">
      <div className="inline-flex max-w-full items-center gap-1 text-xs text-muted-foreground">
        {runIsActive ? (
          <LoaderCircle
            className="size-3.5 shrink-0 animate-spin text-primary"
            aria-hidden="true"
          />
        ) : status === "failed" ? (
          <CircleAlert
            className="size-3.5 shrink-0 text-destructive"
            aria-hidden="true"
          />
        ) : status === "interrupted" ? (
          <CircleStop
            className="size-3.5 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
        ) : (
          <Check
            className="size-3.5 shrink-0 text-primary"
            aria-hidden="true"
          />
        )}
        <span
          className="max-w-[calc(100vw-8rem)] truncate"
          aria-live="polite"
        >
          {statusText}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="size-5 shrink-0 p-0 text-muted-foreground hover:text-foreground"
          aria-label={expanded ? "Collapse activity history" : "Expand activity history"}
          aria-expanded={expanded}
          aria-controls={historyId}
          onClick={() => setExpanded((current) => !current)}
        >
          <ChevronDown
            className={`size-3.5 transition-transform duration-150 ${
              expanded ? "rotate-180" : ""
            }`}
            aria-hidden="true"
          />
        </Button>
      </div>

      <div
        id={historyId}
        hidden={!expanded}
        className="absolute left-0 top-full z-30 mt-1 w-64 max-w-[calc(100vw-6rem)] overflow-hidden rounded-md border border-border/70 bg-popover text-popover-foreground shadow-md animate-in fade-in-0 slide-in-from-top-1 duration-150"
        role="region"
        aria-label="Agent activity history"
      >
        <ol className="max-h-48 divide-y divide-border/50 overflow-y-auto px-2">
          {activities.map((activity) => (
            <li
              key={activity.id}
              className="flex min-w-0 items-center gap-2 py-1.5 text-xs"
            >
              <ActivityIcon activity={activity} runIsActive={runIsActive} />
              <span className="min-w-0 truncate text-muted-foreground">
                {formatActivityHistoryLabel(activity)}
              </span>
            </li>
          ))}
          {activities.length === 0 && (
            <li className="py-2 text-xs text-muted-foreground">
              {isTerminalStatus(status)
                ? "No activity recorded."
                : "Waiting for activity updates..."}
            </li>
          )}
        </ol>
      </div>
    </div>
  );
}
