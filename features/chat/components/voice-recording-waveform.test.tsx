// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  VOICE_WAVEFORM_BAR_COUNT,
  VoiceRecordingWaveform,
} from "./voice-recording-waveform";

type BinFill = (bin: number) => number;

function createAnalyser(fill: BinFill) {
  const analyser = {
    fftSize: 512,
    smoothingTimeConstant: 0.75,
    frequencyBinCount: 128,
    context: { sampleRate: 48000 },
    connect: vi.fn(),
    disconnect: vi.fn(),
    getByteFrequencyData: vi.fn((data: Uint8Array) => {
      for (let index = 0; index < data.length; index += 1) {
        data[index] = fill(index);
      }
    }),
  };
  return analyser;
}

function scaleOf(bar: Element): number {
  const transform = (bar as HTMLElement).style.transform;
  const match = transform.match(/scaleY\(([^)]+)\)/);
  return match ? Number(match[1]) : 0;
}

let rafCallback: FrameRequestCallback | null = null;
let nextFrameId = 1;
let cancelAnimationFrameMock: ReturnType<typeof vi.fn>;

function runFrame(timestamp: number) {
  const callback = rafCallback;
  if (!callback) throw new Error("No animation frame was scheduled.");
  rafCallback = null;
  callback(timestamp);
}

beforeEach(() => {
  rafCallback = null;
  nextFrameId = 1;
  vi.stubGlobal(
    "requestAnimationFrame",
    vi.fn((callback: FrameRequestCallback) => {
      rafCallback = callback;
      const id = nextFrameId;
      nextFrameId += 1;
      return id;
    }),
  );
  cancelAnimationFrameMock = vi.fn(() => {
    rafCallback = null;
  });
  vi.stubGlobal("cancelAnimationFrame", cancelAnimationFrameMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("VoiceRecordingWaveform", () => {
  it("renders 36 vertical bars driven by real analyser frequency data", () => {
    expect(VOICE_WAVEFORM_BAR_COUNT).toBeGreaterThanOrEqual(32);
    expect(VOICE_WAVEFORM_BAR_COUNT).toBeLessThanOrEqual(40);

    let fill: BinFill = () => 0;
    const analyser = createAnalyser((bin) => fill(bin));
    const randomSpy = vi.spyOn(Math, "random");
    const { container } = render(
      <VoiceRecordingWaveform
        analyser={analyser as unknown as AnalyserNode}
        language="auto"
        detectionStatus="detecting"
        detectedLanguage={null}
        activeLanguage="en"
      />,
    );

    const bars = Array.from(
      container.querySelectorAll("[data-waveform-bar]"),
    );
    expect(bars).toHaveLength(36);

    for (let frame = 0; frame < 5; frame += 1) {
      runFrame(1000 + frame * 16);
    }
    expect(analyser.getByteFrequencyData).toHaveBeenCalled();
    expect(bars.every((bar) => scaleOf(bar) <= 0.15)).toBe(true);

    fill = () => 180;
    for (let frame = 0; frame < 10; frame += 1) {
      runFrame(1200 + frame * 16);
    }
    expect(bars.every((bar) => scaleOf(bar) > 0.8)).toBe(true);

    fill = (bin) => (bin < 40 ? 255 : 12);
    for (let frame = 0; frame < 16; frame += 1) {
      runFrame(1500 + frame * 16);
    }
    expect(scaleOf(bars[0])).toBeGreaterThan(scaleOf(bars[bars.length - 1]) + 0.2);
    expect(randomSpy).not.toHaveBeenCalled();
  });

  it("updates the recording timer and language indicator without state churn", () => {
    const analyser = createAnalyser(() => 0);
    const { container, rerender } = render(
      <VoiceRecordingWaveform
        analyser={analyser as unknown as AnalyserNode}
        language="auto"
        detectionStatus="detecting"
        detectedLanguage={null}
        activeLanguage="en"
      />,
    );

    expect(screen.getByText("Detecting language...")).toBeTruthy();
    expect(screen.getByText("Active model: English")).toBeTruthy();

    runFrame(1000);
    expect(container.querySelector(".tabular-nums")?.textContent).toBe("0:00");
    runFrame(3250);
    expect(container.querySelector(".tabular-nums")?.textContent).toBe("0:02");

    rerender(
      <VoiceRecordingWaveform
        analyser={analyser as unknown as AnalyserNode}
        language="auto"
        detectionStatus="detected"
        detectedLanguage="hi"
        activeLanguage="hi"
      />,
    );
    expect(screen.getByText("Hindi detected")).toBeTruthy();
    expect(screen.getByText("Active model: Hindi")).toBeTruthy();

    rerender(
      <VoiceRecordingWaveform
        analyser={analyser as unknown as AnalyserNode}
        language="en"
        detectionStatus="manual"
        detectedLanguage={null}
        activeLanguage="en"
      />,
    );
    expect(screen.getByText("English selected")).toBeTruthy();
  });

  it("cancels animation frames on unmount and analyser swap", () => {
    const analyser = createAnalyser(() => 100);
    const nextAnalyser = createAnalyser(() => 20);
    const { rerender, unmount } = render(
      <VoiceRecordingWaveform
        analyser={analyser as unknown as AnalyserNode}
        language="auto"
        detectionStatus="detecting"
        detectedLanguage={null}
        activeLanguage="en"
      />,
    );

    runFrame(1000);
    rerender(
      <VoiceRecordingWaveform
        analyser={nextAnalyser as unknown as AnalyserNode}
        language="auto"
        detectionStatus="detected"
        detectedLanguage="en"
        activeLanguage="en"
      />,
    );
    expect(cancelAnimationFrameMock).toHaveBeenCalledTimes(1);

    runFrame(1032);
    unmount();
    expect(cancelAnimationFrameMock).toHaveBeenCalledTimes(2);
    expect(rafCallback).toBeNull();
  });
});
