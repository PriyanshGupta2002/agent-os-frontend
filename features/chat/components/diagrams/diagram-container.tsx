"use client";

import type { ReactNode } from "react";
import { cn } from "cn";

interface DiagramContainerProps {
  title: string;
  icon: ReactNode;
  toolbar?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function DiagramContainer({
  title,
  icon,
  toolbar,
  children,
  className,
}: DiagramContainerProps) {
  return (
    <figure
      className={cn(
        "my-4 w-full max-w-full min-w-0 overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-xs",
        className,
      )}
    >
      <figcaption className="flex items-center justify-between gap-2 border-b border-border/70 bg-muted/30 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-background text-muted-foreground ring-1 ring-border/70">
            {icon}
          </span>
          <span className="truncate text-xs font-semibold tracking-wide text-foreground">
            {title}
          </span>
        </div>
        {toolbar}
      </figcaption>
      <div className="min-w-0">{children}</div>
    </figure>
  );
}
