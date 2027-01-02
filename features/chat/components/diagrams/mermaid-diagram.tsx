"use client";

import {
  memo,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTheme } from "next-themes";
import {
  Check,
  CircleAlert,
  Copy,
  Download,
  LoaderCircle,
  Maximize2,
  Workflow,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  copyText,
  downloadTextFile,
} from "@/features/chat/lib/browser-actions";
import { getMermaidDiagramTitle } from "@/features/chat/lib/diagram-utils";

import { DiagramContainer } from "./diagram-container";
import { DiagramToolbar } from "./diagram-toolbar";
import { DiagramViewport } from "./diagram-viewport";
import { loadMermaidRenderer } from "./mermaid-loader";

type RenderState =
  | { key: string; status: "loading" }
  | { key: string; status: "ready"; svg: string; width: number; height: number }
  | { key: string; status: "error" };

interface MermaidDiagramProps {
  source: string;
}

function MermaidDiagramComponent({ source }: MermaidDiagramProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const title = useMemo(() => getMermaidDiagramTitle(source), [source]);
  const reactId = useId();
  const renderId = useMemo(
    () => `agentos-mermaid-${reactId.replace(/[^a-zA-Z0-9_-]/g, "")}`,
    [reactId],
  );

  const renderKey = `${isDark ? "dark" : "light"}:${renderId}:${source}`;
  const [renderState, setRenderState] = useState<RenderState>({
    key: "",
    status: "loading",
  });
  const currentState: RenderState =
    renderState.key === renderKey
      ? renderState
      : { key: renderKey, status: "loading" };
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showSourceKey, setShowSourceKey] = useState<string | null>(null);
  const showSource = showSourceKey === renderKey;
  const copyResetTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  useEffect(() => {
    let cancelled = false;

    async function renderDiagram() {
      try {
        const { mermaid, DOMPurify } = await loadMermaidRenderer();
        if (cancelled) return;

        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
        });

        const result = await mermaid.render(renderId, source, {
          config: {
            theme: isDark ? "dark" : "default",
            securityLevel: "strict",
            fontFamily: "ui-sans-serif, system-ui, sans-serif",
          },
        });
        if (cancelled) return;

        const sanitized = String(
          DOMPurify.sanitize(result.svg, {
            USE_PROFILES: { svg: true, svgFilters: true },
            FORBID_TAGS: [
              "script",
              "iframe",
              "object",
              "embed",
              "foreignobject",
            ],
            FORBID_ATTR: [
              "onload",
              "onclick",
              "onerror",
              "onmouseover",
              "onfocus",
            ],
          }),
        );
        if (!/<svg[\s>]/i.test(sanitized)) {
          throw new Error("The diagram renderer returned an empty SVG.");
        }

        setRenderState({
          key: renderKey,
          status: "ready",
          svg: sanitized,
          width: result.width,
          height: result.height,
        });
      } catch {
        if (!cancelled) {
          setRenderState({ key: renderKey, status: "error" });
        }
      }
    }

    void renderDiagram();
    return () => {
      cancelled = true;
    };
  }, [isDark, renderId, renderKey, source]);

  useEffect(
    () => () => {
      if (copyResetTimeoutRef.current) {
        clearTimeout(copyResetTimeoutRef.current);
      }
    },
    [],
  );

  async function handleCopySource() {
    try {
      await copyText(source);
      setCopied(true);
      toast.success("Mermaid source copied.");
      if (copyResetTimeoutRef.current) {
        clearTimeout(copyResetTimeoutRef.current);
      }
      copyResetTimeoutRef.current = setTimeout(() => {
        setCopied(false);
        copyResetTimeoutRef.current = null;
      }, 1500);
    } catch {
      toast.error("Could not copy the Mermaid source.");
    }
  }

  function handleDownloadSvg() {
    if (currentState.status !== "ready") return;
    downloadTextFile(
      "agentos-diagram.svg",
      `<?xml version="1.0" encoding="UTF-8"?>\n${currentState.svg}`,
      "image/svg+xml;charset=utf-8",
    );
    toast.success("Diagram downloaded as SVG.");
  }

  const isReady = currentState.status === "ready";

  function renderToolbar(includeFullscreen: boolean) {
    return (
      <DiagramToolbar label={`${title} actions`}>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="size-7"
          aria-label={copied ? "Mermaid source copied" : "Copy Mermaid source"}
          title={copied ? "Copied" : "Copy Mermaid source"}
          onClick={() => void handleCopySource()}
        >
          {copied ? (
            <Check className="size-3.5 text-emerald-600" />
          ) : (
            <Copy className="size-3.5" />
          )}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="size-7"
          aria-label="Download diagram as SVG"
          title="Download SVG"
          onClick={handleDownloadSvg}
          disabled={!isReady}
        >
          <Download className="size-3.5" />
        </Button>
        {includeFullscreen && (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className="size-7"
            aria-label="View diagram fullscreen"
            title="Fullscreen"
            onClick={() => setFullscreenOpen(true)}
            disabled={!isReady}
          >
            <Maximize2 className="size-3.5" />
          </Button>
        )}
      </DiagramToolbar>
    );
  }

  return (
    <>
      <DiagramContainer
        title={title}
        icon={<Workflow className="size-3.5" />}
        toolbar={renderToolbar(true)}
      >
        {currentState.status === "loading" && (
          <div
            className="flex min-h-32 items-center justify-center gap-2 p-4 text-xs text-muted-foreground"
            role="status"
          >
            <LoaderCircle className="size-4 animate-spin" />
            Rendering diagram...
          </div>
        )}

        {currentState.status === "error" && (
          <div className="space-y-3 p-4" role="alert">
            <div className="flex items-start gap-2.5">
              <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" />
              <div className="min-w-0 space-y-1">
                <p className="text-sm font-medium">
                  Could not render this diagram
                </p>
                <p className="text-xs leading-5 text-muted-foreground">
                  The Mermaid source may be incomplete or invalid. You can
                  still view or copy it.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() =>
                  setShowSourceKey((current) =>
                    current === renderKey ? null : renderKey,
                  )
                }
              >
                {showSource ? "Hide source" : "View source"}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => void handleCopySource()}
              >
                {copied ? "Copied" : "Copy source"}
              </Button>
            </div>
            {showSource && (
              <pre className="max-h-64 overflow-auto rounded-lg border border-border bg-muted/40 p-3 font-mono text-xs leading-5">
                <code>{source}</code>
              </pre>
            )}
          </div>
        )}

        {currentState.status === "ready" && (
          <DiagramViewport
            svg={currentState.svg}
            width={currentState.width}
            height={currentState.height}
            title={title}
          />
        )}
      </DiagramContainer>

      <Dialog open={fullscreenOpen} onOpenChange={setFullscreenOpen}>
        <DialogContent className="flex h-[92vh] w-[96vw] max-w-[96vw] flex-col gap-0 overflow-hidden p-0 sm:max-w-[96vw]">
          <DialogHeader className="flex-row items-center justify-between gap-3 border-b border-border px-4 py-3 pr-12">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                <Workflow className="size-3.5" />
              </span>
              <DialogTitle className="truncate text-sm font-medium">
                {title}
              </DialogTitle>
            </div>
            {renderToolbar(false)}
          </DialogHeader>
          <div className="min-h-0 flex-1">
            {currentState.status === "ready" && (
              <DiagramViewport
                svg={currentState.svg}
                width={currentState.width}
                height={currentState.height}
                title={title}
                fullscreen
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export const MermaidDiagram = memo(
  MermaidDiagramComponent,
  (previous, next) => previous.source === next.source,
);
