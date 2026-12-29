"use client";

import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, Clock3, MessageSquare, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useConversations } from "@/features/conversations/hooks/use-conversations";
import type { Conversation } from "@/features/conversations/types/conversations.types";
import { useRecentRuns } from "@/features/runs/hooks/use-recent-runs";
import { RunsActivityOverview } from "@/features/runs/components/runs-activity-overview";
import { UsageDashboard } from "./usage-dashboard";

function getUpdatedTime(conversation: Conversation) {
  const updatedAt = new Date(conversation.updated_at);
  if (Number.isNaN(updatedAt.getTime())) return "Date unavailable";

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(updatedAt);
}

export function DashboardOverview() {
  const conversationsQuery = useConversations();
  const runsQuery = useRecentRuns(5);
  const conversations = conversationsQuery.data ?? [];
  const recentRuns = runsQuery.data?.runs ?? [];
  const recentConversations = [...conversations]
    .sort(
      (left, right) =>
        Date.parse(right.updated_at) - Date.parse(left.updated_at),
    )
    .slice(0, 5);
  const latestConversation = recentConversations[0];
  const activeConversations = conversations.filter(
    (conversation) => !conversation.is_archived,
  ).length;

  return (
    <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Welcome to AgentOS
        </h1>
        <p className="text-muted-foreground">
          Your intelligent workspace starts here.
        </p>
      </div>

      {conversationsQuery.isError && (
        <div
          className="flex items-center justify-between gap-4 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm"
          role="alert"
        >
          <span>
            Could not load dashboard conversations.{" "}
            {conversationsQuery.error instanceof Error
              ? conversationsQuery.error.message
              : ""}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void conversationsQuery.refetch()}
          >
            <RefreshCw />
            Retry
          </Button>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Total conversations
            </CardTitle>
          </CardHeader>
          <CardContent>
            {conversationsQuery.isPending ? (
              <div className="h-8 w-16 animate-pulse rounded bg-muted" />
            ) : (
              <p className="text-2xl font-bold">{conversations.length}</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Active conversations
            </CardTitle>
          </CardHeader>
          <CardContent>
            {conversationsQuery.isPending ? (
              <div className="h-8 w-16 animate-pulse rounded bg-muted" />
            ) : (
              <p className="text-2xl font-bold">{activeConversations}</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Latest conversation
            </CardTitle>
          </CardHeader>
          <CardContent>
            {conversationsQuery.isPending ? (
              <div className="h-8 w-40 animate-pulse rounded bg-muted" />
            ) : latestConversation ? (
              <>
                <Link
                  href={`/chat/${latestConversation.id}`}
                  className="block truncate text-lg font-semibold hover:underline"
                  title={latestConversation.title}
                >
                  {latestConversation.title}
                </Link>
                <p className="mt-1 text-xs text-muted-foreground">
                  Updated {getUpdatedTime(latestConversation)}
                </p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                No conversations yet
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Recent runs
            </CardTitle>
          </CardHeader>
          <CardContent>
            {runsQuery.isPending ? (
              <div className="h-8 w-16 animate-pulse rounded bg-muted" />
            ) : runsQuery.isError ? (
              <p className="text-sm text-destructive">Unavailable</p>
            ) : (
              <>
                <p className="text-2xl font-bold">{recentRuns.length}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {recentRuns.filter((run) => run.status === "running").length}{" "}
                  currently running
                </p>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent conversations</CardTitle>
          <CardDescription>
            Your five most recently updated conversations.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {conversationsQuery.isPending ? (
            <p className="text-sm text-muted-foreground">
              Loading conversations...
            </p>
          ) : recentConversations.length > 0 ? (
            <ul className="divide-y divide-border">
              {recentConversations.map((conversation) => (
                <li key={conversation.id}>
                  <Link
                    href={`/chat/${conversation.id}`}
                    className="flex items-center justify-between gap-4 py-3 hover:text-primary"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <MessageSquare className="size-4 shrink-0 text-muted-foreground" />
                      <span className="truncate font-medium">
                        {conversation.title}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                      <Clock3 className="size-3.5" />
                      {getUpdatedTime(conversation)}
                      <ArrowRight className="size-3.5" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              Start a chat to see it here.
            </p>
          )}
        </CardContent>
      </Card>

      <Suspense fallback={null}>
        <UsageDashboard />
      </Suspense>

      <RunsActivityOverview limit={5} />
    </div>
  );
}
