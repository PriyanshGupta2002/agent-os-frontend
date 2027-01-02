"use client";

import type { ReactNode } from "react";

interface DiagramToolbarProps {
  label: string;
  children: ReactNode;
}

export function DiagramToolbar({ label, children }: DiagramToolbarProps) {
  return (
    <div
      role="toolbar"
      aria-label={label}
      className="flex shrink-0 items-center gap-0.5"
    >
      {children}
    </div>
  );
}
