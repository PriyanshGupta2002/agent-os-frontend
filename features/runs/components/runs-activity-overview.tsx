"use client";

import Link from "next/link";
import { Activity, Clock3, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useRecentRuns } from "../hooks/use-recent-runs";
import type {
  RecentRunActivity,
  RunStatus,
} from "../types/runs.types";

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function runStatusClass(status: RunStatus) {
  if (
    status === "running" ||
    status === "pending" ||
    status === "waiting_approval"
  ) {
    return "bg-primary/10 text-primary";
  }
  if (status === "failed") return "bg-destructive/10 text-destructive";
  return "bg-muted text-muted-foreground";
}

function ActivityItem({ activity }: { activity: RecentRunActivity }) {
  return (
    <li className="flex items-start justify-between gap-4 py-3">
      <div className="flex min-w-0 items-start gap-3">
        <Activity className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0">
          <p className="text-sm font-medium">
            {activity.agent} {activity.status}
          </p>
          <Link
            href={`/chat/${activity.conversation_id}`}
            className="block truncate text-xs text-muted-foreground hover:text-primary"
            title={activity.conversation_title}
          >
            {activity.conversation_title}
          </Link>
        </div>
      </div>
      <time
        dateTime={activity.occurred_at}
        className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground"
      >
        <Clock3 className="size-3.5" />
        {formatDate(activity.occurred_at)}
      </time>
    </li>
  );
}

export function RunsActivityOverview({ limit = 10 }: { limit?: number }) {
  const runsQuery = useRecentRuns(limit);
  const runs = runsQuery.data?.runs ?? [];
  const activities = runsQuery.data?.activities ?? [];

  return (
    <>
      {runsQuery.isError && (
        <div
          className="flex items-center justify-between gap-4 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm"
          role="alert"
        >
          <span>
            Could not load run activity.{" "}
            {runsQuery.error instanceof Error ? runsQuery.error.message : ""}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void runsQuery.refetch()}
          >
            <RefreshCw />
            Retry
          </Button>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Recent runs</CardTitle>
            <CardDescription>
              Recent agent executions across your conversations.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {runsQuery.isPending ? (
              <p className="text-sm text-muted-foreground">Loading runs...</p>
            ) : runs.length > 0 ? (
              <ul className="divide-y divide-border">
                {runs.map((run) => (
                  <li key={run.id} className="py-3">
                    <div className="flex items-center justify-between gap-3">
                      <Link
                        href={`/chat/${run.conversation_id}`}
                        className="min-w-0 truncate text-sm font-medium hover:text-primary"
                        title={run.conversation_title}
                      >
                        {run.conversation_title}
                      </Link>
                      <span
                        className={`shrink-0 rounded-full px-2 py-1 text-xs capitalize ${runStatusClass(run.status)}`}
                      >
                        {run.status.replaceAll("_", " ")}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {formatDate(run.started_at ?? run.created_at)}
                    </p>
                    {run.error && (
                      <p className="mt-1 text-xs text-destructive" role="alert">
                        {run.error}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                No runs have been recorded yet.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Agent activity</CardTitle>
            <CardDescription>
              Subagent lifecycle events from recent runs.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {runsQuery.isPending ? (
              <p className="text-sm text-muted-foreground">
                Loading activity...
              </p>
            ) : activities.length > 0 ? (
              <ul className="divide-y divide-border">
                {activities.map((activity) => (
                  <ActivityItem key={activity.id} activity={activity} />
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                No agent activity has been recorded yet.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
