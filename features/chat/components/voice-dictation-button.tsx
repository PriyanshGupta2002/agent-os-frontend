"use client";

import {
  CircleAlert,
  LoaderCircle,
  Mic,
  Square,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  VOICE_LANGUAGE_OPTIONS,
  type TinyAsrDownloadProgress,
  type VoiceLanguageSelection,
} from "@/features/chat/lib/tinyasr-protocol";
import type { VoiceDictationController } from "@/features/chat/hooks/use-voice-dictation";

interface VoiceDictationProps {
  voice: VoiceDictationController;
}

function formatMegabytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isPreparing(status: VoiceDictationController["status"]): boolean {
  return status === "loading-runtime" || status === "downloading-model";
}

function selectionLabel(language: VoiceLanguageSelection): string {
  if (language === "auto") return "Auto";
  if (language === "hi") return "Hindi";
  return "English";
}

function ModelProgress({
  label,
  progress,
}: {
  label: string | null;
  progress: TinyAsrDownloadProgress;
}) {
  const percent =
    progress.total && progress.total > 0
      ? Math.min(100, Math.round((progress.loaded / progress.total) * 100))
      : null;

  return (
    <div className="space-y-1">
      <div
        className="h-1.5 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label={label ?? "Downloading language model"}
        aria-valuemin={0}
        aria-valuemax={progress.total ?? 100}
        aria-valuenow={percent ?? undefined}
      >
        <div
          className={
            percent === null
              ? "h-full w-1/3 animate-pulse rounded-full bg-primary"
              : "h-full rounded-full bg-primary transition-[width]"
          }
          style={percent === null ? undefined : { width: `${percent}%` }}
        />
      </div>
      <p className="text-[11px] tabular-nums text-muted-foreground">
        {formatMegabytes(progress.loaded)}
        {progress.total !== null
          ? ` / ${formatMegabytes(progress.total)}`
          : ""}
        {percent !== null ? ` · ${percent}%` : ""}
      </p>
    </div>
  );
}

export function VoiceLanguageSelector({ voice }: VoiceDictationProps) {
  const isLocked =
    voice.status === "loading-runtime" ||
    voice.status === "downloading-model" ||
    voice.status === "finalizing";

  return (
    <select
      aria-label="Dictation language"
      value={voice.language}
      disabled={isLocked}
      onChange={(event) => {
        voice.setLanguage(event.target.value as VoiceLanguageSelection);
      }}
      className="h-8 rounded-lg border border-input bg-transparent px-2 text-xs font-medium text-muted-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30"
    >
      {VOICE_LANGUAGE_OPTIONS.map((option) => (
        <option
          key={option.value}
          value={option.value}
          disabled={
            option.value === "auto" &&
            voice.status === "listening" &&
            voice.language !== "auto"
          }
        >
          {option.label}
        </option>
      ))}
    </select>
  );
}

export function VoiceDictationButton({ voice }: VoiceDictationProps) {
  const isListening = voice.status === "listening";
  const isFinalizing = voice.status === "finalizing";
  const isPreparingRuntime = isPreparing(voice.status);
  const isDisabled =
    voice.status === "loading-runtime" ||
    voice.status === "downloading-model" ||
    isFinalizing;
  const canCancel = isPreparingRuntime || isListening || isFinalizing;

  const label = isListening
    ? "Stop voice dictation"
    : isFinalizing
      ? "Finalizing voice dictation"
      : isPreparingRuntime
        ? "Preparing voice dictation"
        : "Start voice dictation";

  return (
    <div className="flex items-center gap-1">
      {canCancel && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
          onClick={() => void voice.cancel()}
          aria-label="Cancel voice dictation"
          title="Cancel and discard dictation"
        >
          <X className="size-4" />
        </Button>
      )}

      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={
          isListening
            ? "size-8 rounded-full border border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/15"
            : "size-8 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
        }
        onClick={() => {
          if (isListening) {
            void voice.stop();
          } else {
            void voice.start();
          }
        }}
        disabled={isDisabled}
        aria-label={label}
        title={label}
      >
        {isPreparingRuntime || isFinalizing ? (
          <LoaderCircle className="size-4 animate-spin" />
        ) : isListening ? (
          <span className="flex items-center gap-1">
            <span
              className="size-1.5 animate-pulse rounded-full bg-destructive"
              aria-hidden="true"
            />
            <Square className="size-3 fill-current" />
          </span>
        ) : (
          <Mic className="size-4" />
        )}
      </Button>
    </div>
  );
}

export function VoiceDictationPreview({ voice }: VoiceDictationProps) {
  if (voice.status === "idle" || voice.status === "listening") return null;

  const isLoading =
    voice.status === "loading-runtime" ||
    voice.status === "downloading-model";

  return (
    <div className="mb-2 rounded-xl border border-border/70 bg-muted/30 px-3 py-2 text-xs">
      {isLoading && (
        <div className="space-y-1.5" role="status" aria-live="polite">
          <div className="flex items-center gap-2 text-muted-foreground">
            <LoaderCircle className="size-3.5 animate-spin" />
            <span className="font-medium">
              {voice.status === "loading-runtime"
                ? "Loading voice runtime..."
                : (voice.progressLabel ?? "Downloading language model...")}
            </span>
            <span className="text-muted-foreground/80">
              · {selectionLabel(voice.language)}
            </span>
          </div>

          {voice.status === "downloading-model" && voice.progress && (
            <ModelProgress
              label={voice.progressLabel}
              progress={voice.progress}
            />
          )}
        </div>
      )}

      {voice.status === "finalizing" && (
        <div className="space-y-1.5" role="status" aria-live="polite">
          <div className="flex items-center gap-2 text-muted-foreground">
            <LoaderCircle className="size-3.5 animate-spin" />
            <span className="font-medium">Finalizing transcript...</span>
          </div>
          {voice.progress && (
            <ModelProgress
              label={voice.progressLabel}
              progress={voice.progress}
            />
          )}
        </div>
      )}

      {voice.status === "error" && voice.error && (
        <div className="space-y-2" role="alert">
          <div className="flex items-start gap-2">
            <CircleAlert className="mt-0.5 size-3.5 shrink-0 text-destructive" />
            <p className="leading-5 text-foreground">{voice.error.message}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => void voice.retry()}
            >
              {voice.error.kind === "model-download"
                ? "Retry download"
                : "Try again"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={voice.dismissError}
            >
              Dismiss
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
