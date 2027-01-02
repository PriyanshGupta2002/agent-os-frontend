// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { VoiceDictationController } from "../hooks/use-voice-dictation";
import {
  VoiceDictationButton,
  VoiceDictationPreview,
  VoiceLanguageSelector,
} from "./voice-dictation-button";

function createController(
  overrides: Partial<VoiceDictationController> = {},
): VoiceDictationController {
  return {
    status: "idle",
    language: "auto",
    activeLanguage: null,
    detectionStatus: "idle",
    detectedLanguage: null,
    analyser: null,
    setLanguage: vi.fn(),
    partialText: "",
    progress: null,
    progressLabel: null,
    error: null,
    isBusy: false,
    start: vi.fn(async () => undefined),
    stop: vi.fn(async () => undefined),
    cancel: vi.fn(async () => undefined),
    retry: vi.fn(async () => undefined),
    dismissError: vi.fn(),
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
});

describe("VoiceLanguageSelector", () => {
  it("renders Auto/English/Hindi with Auto selected by default", () => {
    const voice = createController();
    render(<VoiceLanguageSelector voice={voice} />);
    const select = screen.getByLabelText(
      "Dictation language",
    ) as HTMLSelectElement;
    expect(Array.from(select.options).map((option) => option.text)).toEqual([
      "Auto",
      "English",
      "Hindi",
    ]);
    expect(select.value).toBe("auto");

    fireEvent.change(select, { target: { value: "hi" } });
    expect(voice.setLanguage).toHaveBeenCalledWith("hi");
  });

  it("allows manual override while listening but disables Auto once manual", () => {
    const manual = createController({
      status: "listening",
      language: "en",
      activeLanguage: "en",
      detectionStatus: "manual",
      isBusy: true,
    });
    const { rerender } = render(<VoiceLanguageSelector voice={manual} />);
    const select = screen.getByLabelText(
      "Dictation language",
    ) as HTMLSelectElement;
    expect(select.disabled).toBe(false);
    expect(select.querySelector('option[value="auto"]')).toHaveProperty(
      "disabled",
      true,
    );
    fireEvent.change(select, { target: { value: "hi" } });
    expect(manual.setLanguage).toHaveBeenCalledWith("hi");

    const loading = createController({ status: "downloading-model" });
    rerender(<VoiceLanguageSelector voice={loading} />);
    expect((screen.getByLabelText("Dictation language") as HTMLSelectElement).disabled).toBe(
      true,
    );
  });
});

describe("VoiceDictationButton", () => {
  it("starts dictation from the idle mic button without a cancel action", () => {
    const voice = createController();
    render(<VoiceDictationButton voice={voice} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Start voice dictation" }),
    );
    expect(voice.start).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole("button", { name: "Cancel voice dictation" }),
    ).toBeNull();
  });

  it("shows cancel then stop while listening", () => {
    const voice = createController({ status: "listening", isBusy: true });
    const { container } = render(<VoiceDictationButton voice={voice} />);
    const buttons = screen.getAllByRole("button");
    expect(buttons[0].getAttribute("aria-label")).toBe("Cancel voice dictation");
    expect(buttons[1].getAttribute("aria-label")).toBe("Stop voice dictation");

    fireEvent.click(
      screen.getByRole("button", { name: "Stop voice dictation" }),
    );
    expect(voice.stop).toHaveBeenCalledTimes(1);
    fireEvent.click(
      screen.getByRole("button", { name: "Cancel voice dictation" }),
    );
    expect(voice.cancel).toHaveBeenCalledTimes(1);
    expect(container.querySelector("select")).toBeNull();
  });
});

describe("VoiceDictationPreview", () => {
  it("does not render a separate panel during listening", () => {
    const voice = createController({
      status: "listening",
      partialText: "live words",
      isBusy: true,
    });
    const { container } = render(<VoiceDictationPreview voice={voice} />);
    expect(container.firstChild).toBeNull();
    expect(screen.queryByText("live words")).toBeNull();
  });

  it("shows loading runtime and download progress states", () => {
    const loading = createController({ status: "loading-runtime" });
    const { rerender } = render(<VoiceDictationPreview voice={loading} />);
    expect(screen.getByText("Loading voice runtime...")).toBeTruthy();

    const downloading = createController({
      status: "downloading-model",
      language: "hi",
      progressLabel: "Downloading Hindi model",
      progress: { loaded: 5 * 1024 * 1024, total: 10 * 1024 * 1024 },
    });
    rerender(<VoiceDictationPreview voice={downloading} />);
    expect(screen.getByText("Downloading Hindi model")).toBeTruthy();
    const progressbar = screen.getByRole("progressbar", {
      name: "Downloading Hindi model",
    });
    expect(progressbar.getAttribute("aria-valuenow")).toBe("50");
    expect(screen.getByText(/5\.0 MB \/ 10\.0 MB/)).toBeTruthy();
  });

  it("shows finalizing state and optional progress", () => {
    render(
      <VoiceDictationPreview
        voice={createController({
          status: "finalizing",
          isBusy: true,
          progress: { loaded: 1, total: 2 },
          progressLabel: "Loading Hindi model",
        })}
      />,
    );
    expect(screen.getByText("Finalizing transcript...")).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: "Loading Hindi model" })).toBeTruthy();
  });

  it("shows model-download error with retry and dismiss actions", () => {
    const voice = createController({
      status: "error",
      error: {
        kind: "model-download",
        message: "Could not download the TinyASR model (HTTP 503).",
      },
    });
    render(<VoiceDictationPreview voice={voice} />);
    expect(screen.getByRole("alert").textContent).toContain("HTTP 503");
    fireEvent.click(screen.getByRole("button", { name: "Retry download" }));
    expect(voice.retry).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(voice.dismissError).toHaveBeenCalledTimes(1);
  });

  it("shows permission error with generic try-again label", () => {
    const voice = createController({
      status: "error",
      error: {
        kind: "permission",
        message: "Microphone permission was denied.",
      },
    });
    render(<VoiceDictationPreview voice={voice} />);
    expect(screen.getByRole("alert").textContent).toContain(
      "Microphone permission was denied",
    );
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});
