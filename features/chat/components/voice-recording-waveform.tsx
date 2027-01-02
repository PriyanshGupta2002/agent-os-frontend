"use client";

import { memo, useEffect, useRef } from "react";

import type {
  VoiceDetectionStatus,
  VoiceLanguage,
  VoiceLanguageSelection,
} from "@/features/chat/lib/tinyasr-protocol";

export const VOICE_WAVEFORM_BAR_COUNT = 36;
const MAX_BAR_HEIGHT = 28;
const MIN_BAR_SCALE = 0.12;
const DEFAULT_SAMPLE_RATE = 48000;

interface VoiceRecordingWaveformProps {
  analyser: AnalyserNode | null;
  language: VoiceLanguageSelection;
  detectionStatus: VoiceDetectionStatus;
  detectedLanguage: VoiceLanguage | null;
  activeLanguage: VoiceLanguage | null;
}

function modelLabel(language: VoiceLanguage): string {
  return language === "hi" ? "Hindi" : "English";
}

function detectionLabel(
  language: VoiceLanguageSelection,
  detectionStatus: VoiceDetectionStatus,
  detectedLanguage: VoiceLanguage | null,
): string {
  if (language === "auto") {
    return detectionStatus === "detected" && detectedLanguage
      ? `${modelLabel(detectedLanguage)} detected`
      : "Detecting language...";
  }
  return `${modelLabel(language)} selected`;
}

function requestFrame(callback: FrameRequestCallback): number {
  if (typeof requestAnimationFrame === "function") {
    return requestAnimationFrame(callback);
  }
  return setTimeout(() => callback(performance.now()), 16) as unknown as number;
}

function cancelFrame(id: number): void {
  if (typeof cancelAnimationFrame === "function") {
    cancelAnimationFrame(id);
  } else {
    clearTimeout(id);
  }
}

export const VoiceRecordingWaveform = memo(function VoiceRecordingWaveform({
  analyser,
  language,
  detectionStatus,
  detectedLanguage,
  activeLanguage,
}: VoiceRecordingWaveformProps) {
  const barRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const timerRef = useRef<HTMLSpanElement>(null);
  const startedAtRef = useRef<number | null>(null);

  useEffect(() => {
    const bars = barRefs.current;
    const targets = new Float32Array(VOICE_WAVEFORM_BAR_COUNT);
    const smoothed = new Float32Array(VOICE_WAVEFORM_BAR_COUNT);
    const frequencyData = analyser
      ? new Uint8Array(analyser.frequencyBinCount)
      : null;
    let lastRenderedSecond = -1;
    let frameId = 0;

    const renderFrame = (now: number) => {
      if (startedAtRef.current === null) {
        startedAtRef.current = now;
      }

      if (analyser && frequencyData) {
        analyser.getByteFrequencyData(frequencyData);
        const binCount = frequencyData.length;
        const fftSize = analyser.fftSize || 512;
        const sampleRate =
          analyser.context?.sampleRate || DEFAULT_SAMPLE_RATE;
        const binHz = sampleRate / fftSize;
        const startBin = Math.max(
          1,
          Math.min(binCount - 1, Math.floor(60 / binHz)),
        );
        const endBin = Math.max(
          startBin + 1,
          Math.min(binCount, Math.ceil(8000 / binHz)),
        );
        const span = Math.max(1, endBin - startBin);

        for (let index = 0; index < VOICE_WAVEFORM_BAR_COUNT; index += 1) {
          const from = startBin + Math.floor((index / VOICE_WAVEFORM_BAR_COUNT) * span);
          const to = Math.max(
            from + 1,
            startBin +
              Math.floor(((index + 1) / VOICE_WAVEFORM_BAR_COUNT) * span),
          );
          let sum = 0;
          let count = 0;
          for (let bin = from; bin < Math.min(to, binCount); bin += 1) {
            sum += frequencyData[bin];
            count += 1;
          }
          const average = count > 0 ? sum / count : 0;
          targets[index] = Math.min(1, Math.pow(average / 160, 0.7));
        }
      } else {
        targets.fill(0);
      }

      for (let index = 0; index < VOICE_WAVEFORM_BAR_COUNT; index += 1) {
        const target = targets[index];
        const current = smoothed[index];
        const speed = target > current ? 0.45 : 0.14;
        const next = current + (target - current) * speed;
        smoothed[index] = next;
        const bar = bars[index];
        if (bar) {
          const scale =
            MIN_BAR_SCALE +
            Math.min(1, Math.max(0, next)) * (1 - MIN_BAR_SCALE);
          bar.style.transform = `scaleY(${scale.toFixed(3)})`;
        }
      }

      if (startedAtRef.current !== null) {
        const elapsedSeconds = Math.max(
          0,
          Math.floor((now - startedAtRef.current) / 1000),
        );
        if (elapsedSeconds !== lastRenderedSecond) {
          lastRenderedSecond = elapsedSeconds;
          const minutes = Math.floor(elapsedSeconds / 60);
          const seconds = String(elapsedSeconds % 60).padStart(2, "0");
          if (timerRef.current) {
            timerRef.current.textContent = `${minutes}:${seconds}`;
          }
        }
      }

      frameId = requestFrame(renderFrame);
    };

    frameId = requestFrame(renderFrame);
    return () => cancelFrame(frameId);
  }, [analyser]);

  const indicator = detectionLabel(
    language,
    detectionStatus,
    detectedLanguage,
  );

  return (
    <div
      role="group"
      aria-label="Voice recording waveform"
      className="flex h-full w-full flex-col items-center justify-center gap-1 px-2"
    >
      <div
        className="flex items-center justify-center gap-[2px]"
        style={{ height: MAX_BAR_HEIGHT }}
        aria-hidden="true"
      >
        {Array.from({ length: VOICE_WAVEFORM_BAR_COUNT }, (_, index) => (
          <span
            key={index}
            ref={(element) => {
              barRefs.current[index] = element;
            }}
            data-waveform-bar=""
            className="h-7 w-[3px] origin-center rounded-full bg-primary/75 will-change-transform"
            style={{
              height: MAX_BAR_HEIGHT,
              transform: `scaleY(${MIN_BAR_SCALE})`,
            }}
          />
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 text-[10px] leading-none text-muted-foreground">
        <span ref={timerRef} className="tabular-nums">
          0:00
        </span>
        <span aria-hidden="true">·</span>
        <span>{indicator}</span>
        {activeLanguage && (
          <>
            <span aria-hidden="true">·</span>
            <span>Active model: {modelLabel(activeLanguage)}</span>
          </>
        )}
      </div>
    </div>
  );
});
