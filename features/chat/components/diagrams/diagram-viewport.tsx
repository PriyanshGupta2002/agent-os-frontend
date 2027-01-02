"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Scan, ZoomIn, ZoomOut } from "lucide-react";
import { cn } from "cn";

import { Button } from "@/components/ui/button";

const MIN_SCALE = 0.1;
const MAX_SCALE = 3;
const ZOOM_STEP = 0.2;
const FIT_PADDING = 24;

interface DiagramViewportProps {
  svg: string;
  width: number;
  height: number;
  title: string;
  fullscreen?: boolean;
}

function clampScale(value: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, value));
}

export function DiagramViewport({
  svg,
  width,
  height,
  title,
  fullscreen = false,
}: DiagramViewportProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);
  const userZoomedRef = useRef(false);
  const [scale, setScale] = useState(1);

  const computeFitScale = useCallback(() => {
    const viewport = viewportRef.current;
    if (
      !viewport ||
      viewport.clientWidth <= 0 ||
      width <= 0 ||
      height <= 0
    ) {
      return 1;
    }

    const availableWidth = Math.max(
      viewport.clientWidth - FIT_PADDING,
      1,
    );
    if (fullscreen) {
      const availableHeight = Math.max(
        viewport.clientHeight - FIT_PADDING,
        1,
      );
      return clampScale(
        Math.min(availableWidth / width, availableHeight / height),
      );
    }

    return clampScale(Math.min(1, availableWidth / width));
  }, [fullscreen, height, width]);

  useEffect(() => {
    userZoomedRef.current = false;

    const viewport = viewportRef.current;
    if (!viewport || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(() => {
      if (!userZoomedRef.current) setScale(computeFitScale());
    });
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [computeFitScale, svg]);

  function updateZoom(nextScale: number) {
    userZoomedRef.current = true;
    setScale(clampScale(Math.round(nextScale * 100) / 100));
  }

  function fitToScreen() {
    userZoomedRef.current = false;
    setScale(computeFitScale());
  }

  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType === "touch" || event.button !== 0) return;

    const viewport = viewportRef.current;
    if (!viewport) return;
    if (
      viewport.scrollWidth <= viewport.clientWidth &&
      viewport.scrollHeight <= viewport.clientHeight
    ) {
      return;
    }

    dragRef.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left: viewport.scrollLeft,
      top: viewport.scrollTop,
    };
    viewport.setPointerCapture?.(event.pointerId);
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    const viewport = viewportRef.current;
    if (!drag || !viewport || drag.pointerId !== event.pointerId) return;

    viewport.scrollLeft = drag.left - (event.clientX - drag.x);
    viewport.scrollTop = drag.top - (event.clientY - drag.y);
  }

  function endPan(event: React.PointerEvent<HTMLDivElement>) {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    const viewport = viewportRef.current;
    if (viewport?.hasPointerCapture?.(event.pointerId)) {
      viewport.releasePointerCapture(event.pointerId);
    }
  }

  if (width <= 0 || height <= 0) return null;

  const displayWidth = Math.max(1, Math.round(width * scale));
  const displayHeight = Math.max(1, Math.round(height * scale));

  return (
    <div className={fullscreen ? "relative h-full min-h-0" : "relative"}>
      <div
        ref={viewportRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endPan}
        onPointerCancel={endPan}
        className={cn(
          "cursor-grab select-none overflow-auto overscroll-contain bg-muted/15 p-3 active:cursor-grabbing sm:p-4",
          fullscreen ? "h-full" : "max-h-[min(60vh,460px)]",
        )}
        aria-label={`${title} viewport`}
      >
        <div
          className="mx-auto"
          style={{ width: displayWidth, height: displayHeight }}
        >
          <div
            className="diagram-svg"
            style={{
              width,
              height,
              transform: `scale(${scale})`,
              transformOrigin: "top left",
            }}
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        </div>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-end p-2">
        <div className="pointer-events-auto flex items-center gap-0.5 rounded-lg border border-border/80 bg-background/90 p-0.5 shadow-sm backdrop-blur-sm">
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className="size-7"
            aria-label="Zoom out"
            title="Zoom out"
            onClick={() => updateZoom(scale - ZOOM_STEP)}
            disabled={scale <= MIN_SCALE}
          >
            <ZoomOut className="size-3.5" />
          </Button>
          <span
            className="min-w-10 px-1 text-center text-[11px] font-medium tabular-nums text-muted-foreground"
            aria-live="polite"
          >
            {Math.round(scale * 100)}%
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className="size-7"
            aria-label="Zoom in"
            title="Zoom in"
            onClick={() => updateZoom(scale + ZOOM_STEP)}
            disabled={scale >= MAX_SCALE}
          >
            <ZoomIn className="size-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className="size-7"
            aria-label="Fit diagram to screen"
            title="Fit to screen"
            onClick={fitToScreen}
          >
            <Scan className="size-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
