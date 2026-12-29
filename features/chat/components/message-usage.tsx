"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Gauge } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "cn";

import { useMessageUsage } from "../hooks/use-usage";
import {
  formatInr,
  formatTokens,
  formatUsd,
  pricingLabel,
  pricingStatusBadgeClass,
} from "@/features/usage/lib/format";

interface PanelPosition {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
}

export function MessageUsage({
  messageId,
  pollUntilAvailable = false,
}: {
  messageId: string;
  pollUntilAvailable?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [panelPosition, setPanelPosition] = useState<PanelPosition | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const { data, isPending, isError, error } = useMessageUsage(messageId, {
    pollUntilAvailable,
  });

  const updatePanelPosition = useCallback(() => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.min(352, window.innerWidth - 24);
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    if (spaceBelow < 280 && spaceAbove > spaceBelow) {
      setPanelPosition({
        left,
        width,
        bottom: window.innerHeight - rect.top + 8,
      });
    } else {
      setPanelPosition({
        left,
        width,
        top: rect.bottom + 8,
      });
    }
  }, []);

  useEffect(() => {
    if (!expanded) return;
    updatePanelPosition();

    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (
        panelRef.current?.contains(target) ||
        buttonRef.current?.contains(target)
      ) {
        return;
      }
      setExpanded(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setExpanded(false);
    }

    function handleScroll(event: Event) {
      if (panelRef.current?.contains(event.target as Node)) return;
      updatePanelPosition();
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", updatePanelPosition);
    window.addEventListener("scroll", handleScroll, true);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", updatePanelPosition);
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, [expanded, updatePanelPosition]);

  const tokenSummary =
    data && data.usage_available
      ? [
          data.aggregate_input_tokens > 0
            ? `${formatTokens(data.aggregate_input_tokens)} in`
            : null,
          data.aggregate_output_tokens > 0
            ? `${formatTokens(data.aggregate_output_tokens)} out`
            : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : null;
  const collapsedSummary =
    data && data.usage_available
      ? (formatUsd(data.aggregate_estimated_usd) ?? tokenSummary ?? "Usage")
      : data
        ? "No usage"
        : "Usage";

  const totalUsd = formatUsd(data?.aggregate_estimated_usd);
  const totalInr = formatInr(data?.aggregate_estimated_inr);
  const hasExtraTokens =
    (data?.aggregate_input_tokens ?? 0) > 0 ||
    (data?.aggregate_output_tokens ?? 0) > 0;

  function toggleExpanded() {
    if (expanded) {
      setExpanded(false);
    } else {
      updatePanelPosition();
      setExpanded(true);
    }
  }

  const panelStyle: CSSProperties | undefined = panelPosition
    ? {
        left: panelPosition.left,
        width: panelPosition.width,
        top: panelPosition.top,
        bottom: panelPosition.bottom,
      }
    : undefined;

  const panel =
    expanded && panelPosition && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={panelRef}
            style={panelStyle}
            className={cn(
              "fixed z-[100] max-h-[min(26rem,calc(100vh-1.5rem))] overflow-y-auto",
              "rounded-xl border border-border/70 bg-popover p-3 text-popover-foreground shadow-xl",
              "animate-in fade-in-0 slide-in-from-top-1 duration-150",
            )}
            role="region"
            aria-label="Message usage details"
          >
            {isError ? (
              <p className="text-xs text-destructive" role="alert">
                Could not load usage details.{" "}
                {error instanceof Error ? error.message : ""}
              </p>
            ) : !data || !data.usage_available ? (
              <p className="text-xs text-muted-foreground">
                No usage recorded for this response.
              </p>
            ) : (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground">
                      Response usage
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                      {totalUsd ? (
                        <span className="text-base font-semibold leading-tight text-foreground">
                          {totalUsd}
                        </span>
                      ) : null}
                      {totalInr ? (
                        <span className="text-[11px] text-muted-foreground">
                          {totalInr}
                        </span>
                      ) : null}
                      {!totalUsd && !totalInr ? (
                        <span className="text-xs text-muted-foreground">
                          Unpriced
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium",
                      pricingStatusBadgeClass(data.pricing_status),
                    )}
                  >
                    {pricingLabel(data.pricing_status)}
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2">
                  <div className="rounded-lg bg-muted/50 px-2.5 py-2">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Input
                    </p>
                    <p className="mt-0.5 text-xs font-medium text-foreground">
                      {formatTokens(data.aggregate_input_tokens)} in
                    </p>
                  </div>
                  <div className="rounded-lg bg-muted/50 px-2.5 py-2">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      Output
                    </p>
                    <p className="mt-0.5 text-xs font-medium text-foreground">
                      {formatTokens(data.aggregate_output_tokens)} out
                    </p>
                  </div>
                </div>

                {!hasExtraTokens && (
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    Token usage was not returned for this response.
                  </p>
                )}

                {data.models.length > 0 && (
                  <div className="mt-3 border-t border-border/60 pt-2">
                    <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                      Models
                    </p>
                    <p className="mt-1 truncate text-xs text-foreground">
                      {data.models
                        .map((model) => `${model.provider}/${model.model}`)
                        .join(", ")}
                    </p>
                  </div>
                )}

                {data.invocations.length > 0 && (
                  <div className="mt-3 border-t border-border/60 pt-2">
                    <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                      Invocations
                    </p>
                    <div className="mt-1.5 max-h-36 space-y-1.5 overflow-y-auto pr-1">
                      {data.invocations.map((invocation) => (
                        <div
                          key={invocation.invocation_id}
                          className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 rounded-md bg-muted/30 px-2 py-1.5 text-[11px]"
                        >
                          <span className="min-w-0 truncate font-medium text-foreground">
                            {invocation.model}
                          </span>
                          <span className="flex flex-wrap items-center gap-x-1.5 text-muted-foreground">
                            <span>
                              {formatTokens(invocation.input_tokens ?? 0)} in
                            </span>
                            <span>
                              {formatTokens(invocation.output_tokens ?? 0)} out
                            </span>
                            {invocation.cached_input_tokens !== null && (
                              <span>
                                {formatTokens(invocation.cached_input_tokens)}{" "}
                                cached
                              </span>
                            )}
                            {invocation.reasoning_tokens !== null && (
                              <span>
                                {formatTokens(invocation.reasoning_tokens)}{" "}
                                reasoning
                              </span>
                            )}
                            <span
                              className={cn(
                                "rounded-full px-1.5 py-0.5 text-[9px] font-medium",
                                pricingStatusBadgeClass(
                                  invocation.pricing_status,
                                ),
                              )}
                            >
                              {pricingLabel(invocation.pricing_status)}
                            </span>
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {data.pricing_status !== "priced" && (
                  <p className="mt-3 border-t border-border/60 pt-2 text-[10px] text-muted-foreground">
                    Cost is an estimate. Some invocations could not be priced.
                  </p>
                )}
              </>
            )}
          </div>,
          document.body,
        )
      : null;

  return (
    <div className="relative inline-flex">
      <Button
        ref={buttonRef}
        type="button"
        variant="ghost"
        size="sm"
        onClick={toggleExpanded}
        className={cn(
          "h-7 gap-1.5 rounded-full border border-border/60 bg-background/40 px-2.5 text-[11px] font-medium text-muted-foreground",
          "hover:border-border hover:bg-muted/60 hover:text-foreground",
          expanded && "border-border bg-muted/60 text-foreground",
        )}
        aria-expanded={expanded}
        aria-busy={isPending}
        aria-label={expanded ? "Hide usage details" : "Show usage details"}
      >
        <Gauge className="size-3.5 shrink-0" aria-hidden="true" />
        {isPending ? (
          <Skeleton className="h-3 w-12 rounded-full" />
        ) : (
          <span>{collapsedSummary}</span>
        )}
        <ChevronDown
          className={cn(
            "size-3 shrink-0 transition-transform",
            expanded && "rotate-180",
          )}
          aria-hidden="true"
        />
      </Button>
      {panel}
    </div>
  );
}
