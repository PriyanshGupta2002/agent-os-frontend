"use client";

import { useMemo, useState } from "react";
import { cn } from "cn";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

import { useUsageSummary, useUsageHistoryInfinite } from "@/features/chat/hooks/use-usage";
import {
  costText,
  formatTokens,
  formatUsd,
  formatInr,
  pricingLabel,
  pricingStatusBadgeClass,
} from "@/features/usage/lib/format";
import type { ModelBreakdownItem, UsageSummary } from "@/features/usage/types/usage.types";

type Preset = "7d" | "30d" | "90d" | "custom";

function toDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatDate(dateStr: string): string {
  const d = new Date(dateStr);
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(d);
}

type MoneyCardProps = { label: string; value: number | null | undefined; currency: "USD" | "INR" };

function MoneyCardSummary({ label, value, currency }: MoneyCardProps) {
  const formatted =
    value === null || value === undefined
      ? "Unpriced"
      : currency === "USD"
        ? formatUsd(value)
        : formatInr(value);
  return (
    <Card>
      <CardHeader>
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-2xl font-bold">{formatted}</p>
      </CardHeader>
    </Card>
  );
}

export function UsageDashboard() {
  const [preset, setPreset] = useState<Preset>("30d");
  const [customFrom, setCustomFrom] = useState<string>("");
  const [customTo, setCustomTo] = useState<string>("");

  const { from, to } = useMemo(() => {
    if (preset === "custom") return { from: customFrom, to: customTo };
    const now = new Date();
    const today = toDateString(now);
    const days = preset === "7d" ? 6 : preset === "30d" ? 29 : 89;
    const start = new Date(now.getTime() - days * 86400000);
    return { from: toDateString(start), to: today };
  }, [preset, customFrom, customTo]);

  const { data: summaryData, isPending: summaryPending, isError: summaryError } = useUsageSummary(from, to);
  const { data: historyPages, isPending: historyPending, isError: historyError, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useUsageHistoryInfinite({ from, to, limit: 25 });

  const history = useMemo(
    () => historyPages?.pages.flatMap((page) => page.items ?? []) ?? [],
    [historyPages],
  );

  const summary: UsageSummary | undefined = summaryData;

  const dailyItems = summary?.daily_timeline ?? [];
  const dailyUsesUsd = dailyItems.some((item) => item.estimated_usd !== null);
  const maxDailyCost = Math.max(
    0,
    ...dailyItems.map((item) =>
      dailyUsesUsd ? (item.estimated_usd ?? 0) : (item.estimated_inr ?? 0),
    ),
  );

  const presetOptions: { label: string; value: Preset }[] = [
    { label: "Last 7 days", value: "7d" },
    { label: "Last 30 days", value: "30d" },
    { label: "Last 90 days", value: "90d" },
    { label: "Custom range", value: "custom" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-2">
        {presetOptions.map(({ label, value }) => (
          <Button
            key={value}
            variant={preset === value ? "default" : "outline"}
            size="sm"
            onClick={() => setPreset(value)}
            aria-pressed={preset === value}
          >
            {label}
          </Button>
        ))}
        {preset === "custom" && (
          <>
            <Input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="w-36 px-2 py-1.5 text-xs"
            />
            <Input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="w-36 px-2 py-1.5 text-xs"
            />
          </>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Usage summary</CardTitle>
          <CardDescription>
            {from} to {to}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {summaryPending ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-8 w-32 animate-pulse rounded bg-muted" />
              ))}
            </div>
          ) : summaryError ? (
            <p className="text-sm text-destructive">
              Could not load usage summary.
            </p>
          ) : summary ? (
            <>
              <div className="grid gap-3 md:grid-cols-4">
                <MoneyCardSummary label="Total spend (USD)" value={summary.summary.total_estimated_usd} currency="USD" />
                <MoneyCardSummary label="Total spend (INR)" value={summary.summary.total_estimated_inr} currency="INR" />
                <MoneyCardSummary label="Avg cost per response (USD)" value={summary.per_response_average.average_cost_usd} currency="USD" />
                <MoneyCardSummary label="Avg cost per response (INR)" value={summary.per_response_average.average_cost_inr} currency="INR" />
              </div>
              <div className="mt-3 grid gap-3 md:grid-cols-4">
                <Card>
                  <CardHeader>
                    <p className="text-xs text-muted-foreground">Total input tokens</p>
                    <p className="text-2xl font-bold">{formatTokens(summary.summary.total_input_tokens)}</p>
                  </CardHeader>
                </Card>
                <Card>
                  <CardHeader>
                    <p className="text-xs text-muted-foreground">Total output tokens</p>
                    <p className="text-2xl font-bold">{formatTokens(summary.summary.total_output_tokens)}</p>
                  </CardHeader>
                </Card>
                <Card>
                  <CardHeader>
                    <p className="text-xs text-muted-foreground">Total invocations</p>
                    <p className="text-2xl font-bold">{formatTokens(summary.summary.total_invocations)}</p>
                  </CardHeader>
                </Card>
                <Card>
                  <CardHeader>
                    <p className="text-xs text-muted-foreground">Unpriced invocations</p>
                    <p className="text-2xl font-bold">{summary.summary.unpriced_invocations}</p>
                  </CardHeader>
                </Card>
              </div>
              {(summary.summary.total_estimated_usd === null ||
                summary.summary.total_estimated_inr === null) &&
              summary.summary.unpriced_invocations > 0 && (
                <p className="mt-2 text-sm text-destructive">
                  Unpriced: no model pricing configured for these records.
                </p>
              )}
              {summary.summary.total_estimated_usd !== null &&
                summary.summary.total_estimated_inr !== null &&
                summary.summary.unpriced_invocations > 0 && (
                  <p className="mt-2 text-sm text-muted-foreground">
                    Known spend only includes priced invocations. {summary.summary.unpriced_invocations} unpriced
                    invocation{summary.summary.unpriced_invocations !== 1 ? "s" : ""}.
                  </p>
                )}
            </>
          ) : (
            <p className="text-muted-foreground text-sm">No usage data for this range.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Daily usage</CardTitle>
          <CardDescription>
            {from} to {to}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {summaryPending ? (
            <div className="h-8 w-32 animate-pulse rounded bg-muted" />
          ) : summaryError ? (
            <p className="text-sm text-destructive">
              Could not load daily usage.
            </p>
          ) : summary && summary.daily_timeline.length > 0 ? (
            <ul className="divide-y divide-border space-y-1">
              {summary.daily_timeline.map((item) => {
                const dailyValue = dailyUsesUsd
                  ? (item.estimated_usd ?? 0)
                  : (item.estimated_inr ?? 0);
                const pct = maxDailyCost > 0 ? Math.min(100, Math.round(dailyValue / maxDailyCost * 100)) : 0;
                return (
                  <li key={item.date} className="flex items-center gap-3 text-sm text-muted-foreground">
                    <span className="w-14 text-xs">{formatDate(item.date)}</span>
                    <span className="h-2 flex-1 overflow-hidden rounded bg-muted" aria-hidden="true">
                      <span className="block h-full bg-primary" style={{ width: `${pct}%` }} />
                    </span>
                    <span className="text-xs font-medium">{costText(item.estimated_usd, item.estimated_inr)}</span>
                    <span className="text-xs">
                      {item.input_tokens} in · {item.output_tokens} out
                    </span>
                    <span className="text-xs">
                      {item.priced_invocations} inv · {item.unpriced_invocations} unpriced
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : summary && summary.daily_timeline.length === 0 ? (
            <p className="text-muted-foreground text-sm">No daily data for this range.</p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Model breakdown</CardTitle>
        </CardHeader>
        <CardContent>
          {summaryPending ? (
            <div className="h-8 w-32 animate-pulse rounded bg-muted" />
          ) : summaryError ? (
            <p className="text-sm text-destructive">
              Could not load model breakdown.
            </p>
          ) : summary && summary.model_breakdown.length > 0 ? (
            <div className="overflow-hidden rounded-lg border border-border/70">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead>Provider</TableHead>
                    <TableHead>Model</TableHead>
                    <TableHead className="text-right">Invocations</TableHead>
                    <TableHead className="text-right">Input tokens</TableHead>
                    <TableHead className="text-right">Output tokens</TableHead>
                    <TableHead className="text-right">Cost</TableHead>
                    <TableHead className="text-right">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {summary.model_breakdown.map((m: ModelBreakdownItem) => {
                    const status =
                      m.unpriced_invocations === 0
                        ? "priced"
                        : m.unpriced_invocations >= m.invocation_count
                          ? "unpriced"
                          : "partial";
                    return (
                      <TableRow key={`${m.provider}-${m.model}`}>
                        <TableCell>
                          <span className="inline-flex items-center rounded-md bg-muted px-2 py-0.5 text-xs font-medium capitalize text-muted-foreground">
                            {m.provider}
                          </span>
                        </TableCell>
                        <TableCell className="max-w-56 truncate font-medium text-foreground">
                          {m.model}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatTokens(m.invocation_count)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatTokens(m.input_tokens)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatTokens(m.output_tokens)}
                        </TableCell>
                        <TableCell className="text-right font-medium tabular-nums text-foreground">
                          {costText(m.estimated_usd, m.estimated_inr)}
                        </TableCell>
                        <TableCell className="text-right">
                          <span
                            className={cn(
                              "inline-flex rounded-full px-2 py-0.5 text-xs font-medium",
                              pricingStatusBadgeClass(status),
                            )}
                          >
                            {pricingLabel(status)}
                          </span>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          ) : summary && summary.model_breakdown.length === 0 ? (
            <p className="text-muted-foreground text-sm">No model data.</p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Usage history</CardTitle>
          <CardDescription>
            {summary?.total_assistant_responses ?? 0} assistant responses.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {historyPending ? (
            <div className="h-8 w-32 animate-pulse rounded bg-muted" />
          ) : historyError ? (
            <p className="text-sm text-destructive">
              Could not load usage history.
            </p>
          ) : history.length > 0 ? (
            <div className="overflow-hidden rounded-lg border border-border/70">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead>Timestamp</TableHead>
                    <TableHead>Provider / Model</TableHead>
                    <TableHead className="text-right">Input tokens</TableHead>
                    <TableHead className="text-right">Output tokens</TableHead>
                    <TableHead className="text-right">Cost</TableHead>
                    <TableHead className="text-right">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {history.map((item, index) => (
                    <TableRow key={`${item.recorded_at}-${index}`}>
                      <TableCell className="text-muted-foreground">
                        {formatDate(item.recorded_at)}
                      </TableCell>
                      <TableCell>
                        {item.models.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {item.models.map((model) => (
                              <span
                                key={model}
                                className="inline-flex items-center rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-foreground"
                              >
                                {model}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatTokens(item.input_tokens)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatTokens(item.output_tokens)}
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums text-foreground">
                        {costText(item.estimated_usd, item.estimated_inr)}
                      </TableCell>
                      <TableCell className="text-right">
                        <span
                          className={cn(
                            "inline-flex rounded-full px-2 py-0.5 text-xs font-medium",
                            pricingStatusBadgeClass(item.pricing_status),
                          )}
                        >
                          {pricingLabel(item.pricing_status)}
                        </span>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : history.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              No usage records yet. Start a chat to generate usage data.
            </p>
          ) : null}
        </CardContent>
        {hasNextPage && (
          <CardContent className="px-4 py-2 flex justify-end">
            <Button variant="ghost" size="sm" onClick={() => fetchNextPage()} disabled={isFetchingNextPage}>
              {isFetchingNextPage ? "Loading..." : "Load more"}
            </Button>
          </CardContent>
        )}
      </Card>
    </div>
  );
}
