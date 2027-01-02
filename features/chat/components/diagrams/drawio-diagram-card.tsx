"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
} from "lucide-react";
import { cn } from "cn";
import { toast } from "sonner";

import {
  Button,
  buttonVariants,
} from "@/components/ui/button";
import {
  copyText,
  downloadTextFile,
} from "@/features/chat/lib/browser-actions";

import { DiagramContainer } from "./diagram-container";
import { DiagramToolbar } from "./diagram-toolbar";

interface DrawioDiagramCardProps {
  source: string;
}

export function DrawioDiagramCard({ source }: DrawioDiagramCardProps) {
  const [copied, setCopied] = useState(false);
  const copyResetTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  useEffect(
    () => () => {
      if (copyResetTimeoutRef.current) {
        clearTimeout(copyResetTimeoutRef.current);
      }
    },
    [],
  );

  async function handleCopy() {
    try {
      await copyText(source);
      setCopied(true);
      toast.success("Draw.io XML copied.");
      if (copyResetTimeoutRef.current) {
        clearTimeout(copyResetTimeoutRef.current);
      }
      copyResetTimeoutRef.current = setTimeout(() => {
        setCopied(false);
        copyResetTimeoutRef.current = null;
      }, 1500);
    } catch {
      toast.error("Could not copy the Draw.io XML.");
    }
  }

  function handleDownload() {
    downloadTextFile(
      "agentos-diagram.drawio",
      source,
      "application/xml;charset=utf-8",
    );
    toast.success("Draw.io diagram downloaded.");
  }

  return (
    <DiagramContainer
      title="Draw.io Diagram"
      icon={<FileCode2 className="size-3.5" />}
      toolbar={
        <DiagramToolbar label="Draw.io diagram actions">
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className="size-7"
            aria-label={copied ? "Draw.io XML copied" : "Copy Draw.io XML"}
            title={copied ? "Copied" : "Copy Draw.io XML"}
            onClick={() => void handleCopy()}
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
            aria-label="Download .drawio file"
            title="Download .drawio"
            onClick={handleDownload}
          >
            <Download className="size-3.5" />
          </Button>
          <a
            href="https://app.diagrams.net/"
            target="_blank"
            rel="noreferrer noopener"
            aria-label="Open diagrams.net"
            title="Open diagrams.net"
            className={cn(
              buttonVariants({ variant: "ghost", size: "icon-xs" }),
              "size-7",
            )}
          >
            <ExternalLink className="size-3.5" />
          </a>
        </DiagramToolbar>
      }
    >
      <div className="flex items-start gap-3 p-4">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
          <FileCode2 className="size-4" />
        </div>
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-medium">Editable diagrams.net XML</p>
          <p className="text-xs leading-5 text-muted-foreground">
            Download the .drawio file and open it in diagrams.net to preview or
            edit the diagram.
          </p>
        </div>
      </div>

      <details className="border-t border-border/70">
        <summary className="cursor-pointer px-4 py-2.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
          View XML source
        </summary>
        <pre className="max-h-64 overflow-auto border-t border-border/70 bg-muted/30 p-3 font-mono text-xs leading-5">
          <code>{source}</code>
        </pre>
      </details>
    </DiagramContainer>
  );
}
