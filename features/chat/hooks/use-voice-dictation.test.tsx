// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  TinyAsrEvent,
  TinyAsrLanguageDetection,
  VoiceLanguageSelection,
} from "../lib/tinyasr-protocol";

const MANIFEST = [
  {
    languages: ["tinylid"],
    model:
      "https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/tinylid.bin.gz",
    version: 10,
  },
  {
    languages: ["silero-vad"],
    model:
      "https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/silero_vad.onnx.gz",
    version: 10,
  },
  {
    languages: ["en", "ru", "uk"],
    model:
      "https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/en-ru-uk.tzf.gz",
    version: 10,
  },
  {
    languages: ["hi", "hi-Deva", "mr"],
    model:
      "https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/hi-mr-ur.tzf.gz",
    version: 10,
  },
];

const workerMocks = vi.hoisted(() => {
  const instances: Array<{
    onEvents?: (events: TinyAsrEvent[]) => void;
    onError?: (message: string) => void;
  }> = [];
  return {
    instances,
    initRuntime: vi.fn(),
    loadTinylid: vi.fn(),
    detectLanguage: vi.fn(),
    loadModel: vi.fn(),
    startSession: vi.fn(),
    sendAudio: vi.fn(),
    stopSession: vi.fn(),
    cancelSession: vi.fn(),
    dispose: vi.fn(),
    terminate: vi.fn(),
  };
});

vi.mock("../lib/tinyasr-worker-client", () => ({
  TinyAsrWorkerClient: class {
    onEvents?: (events: TinyAsrEvent[]) => void;
    onError?: (message: string) => void;
    initRuntime = workerMocks.initRuntime;
    loadTinylid = workerMocks.loadTinylid;
    detectLanguage = workerMocks.detectLanguage;
    loadModel = workerMocks.loadModel;
    startSession = workerMocks.startSession;
    sendAudio = workerMocks.sendAudio;
    stopSession = workerMocks.stopSession;
    cancelSession = workerMocks.cancelSession;
    dispose = workerMocks.dispose;
    terminate = workerMocks.terminate;

    constructor() {
      workerMocks.instances.push(this);
    }
  },
}));

const modelMocks = vi.hoisted(() => ({
  loadTinyAsrWasm: vi.fn(),
  fetchTinyAsrManifest: vi.fn(),
  fetchTinyAsrAsset: vi.fn(),
}));

vi.mock("../lib/tinyasr-models", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../lib/tinyasr-models")>();
  return {
    ...actual,
    loadTinyAsrWasm: modelMocks.loadTinyAsrWasm,
    fetchTinyAsrManifest: modelMocks.fetchTinyAsrManifest,
    fetchTinyAsrAsset: modelMocks.fetchTinyAsrAsset,
  };
});

import {
  TinyAsrModelError,
} from "../lib/tinyasr-models";
import { useVoiceDictation } from "./use-voice-dictation";

interface FakeTrack {
  stop: ReturnType<typeof vi.fn>;
}

interface FakeAnalyserNode {
  fftSize: number;
  smoothingTimeConstant: number;
  frequencyBinCount: number;
  context: { sampleRate: number };
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  getByteFrequencyData: ReturnType<typeof vi.fn>;
}

interface FakeGainNode {
  gain: { value: number };
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
}

interface FakeAudioContext {
  state: string;
  destination: Record<string, never>;
  audioWorklet: { addModule: ReturnType<typeof vi.fn> };
  createMediaStreamSource: ReturnType<typeof vi.fn>;
  createAnalyser: ReturnType<typeof vi.fn>;
  createGain: ReturnType<typeof vi.fn>;
  resume: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
}

interface FakeAudioNode {
  port: {
    onmessage: ((event: MessageEvent<Float32Array>) => void) | null;
    close: ReturnType<typeof vi.fn>;
  };
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
}

const audioContexts: FakeAudioContext[] = [];
const audioNodes: FakeAudioNode[] = [];
const analyserNodes: FakeAnalyserNode[] = [];
const gainNodes: FakeGainNode[] = [];
const audioSources: Array<{
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
}> = [];

class MockAudioContext implements FakeAudioContext {
  state = "suspended";
  destination = {};
  audioWorklet = { addModule: vi.fn(async () => undefined) };
  createMediaStreamSource = vi.fn(() => {
    const source = {
      connect: vi.fn(),
      disconnect: vi.fn(),
    };
    audioSources.push(source);
    return source;
  });
  createAnalyser = vi.fn(() => {
    const analyser: FakeAnalyserNode = {
      fftSize: 2048,
      smoothingTimeConstant: 0.8,
      frequencyBinCount: 128,
      context: { sampleRate: 48000 },
      connect: vi.fn(),
      disconnect: vi.fn(),
      getByteFrequencyData: vi.fn(),
    };
    analyserNodes.push(analyser);
    return analyser;
  });
  createGain = vi.fn(() => {
    const gain: FakeGainNode = {
      gain: { value: 1 },
      connect: vi.fn(),
      disconnect: vi.fn(),
    };
    gainNodes.push(gain);
    return gain;
  });
  resume = vi.fn(async () => {
    this.state = "running";
  });
  close = vi.fn(async () => undefined);

  constructor() {
    audioContexts.push(this);
  }
}

class MockAudioWorkletNode implements FakeAudioNode {
  port = {
    onmessage: null as ((event: MessageEvent<Float32Array>) => void) | null,
    close: vi.fn(),
  };
  connect = vi.fn();
  disconnect = vi.fn();

  constructor() {
    audioNodes.push(this);
  }
}

function createFakeStream() {
  const track: FakeTrack = { stop: vi.fn() };
  const stream = {
    getTracks: vi.fn(() => [track]),
  };
  return { stream: stream as unknown as MediaStream, track, raw: stream };
}

let getUserMedia: ReturnType<typeof vi.fn>;
let fetchSpy: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.clearAllMocks();
  workerMocks.instances.length = 0;
  audioContexts.length = 0;
  audioNodes.length = 0;
  audioSources.length = 0;
  analyserNodes.length = 0;
  gainNodes.length = 0;

  workerMocks.initRuntime.mockResolvedValue(10);
  workerMocks.loadTinylid.mockResolvedValue(undefined);
  workerMocks.detectLanguage.mockResolvedValue({
    detected: false,
    language: null,
    probability: 0,
  });
  workerMocks.loadModel.mockResolvedValue(undefined);
  workerMocks.startSession.mockResolvedValue(undefined);
  workerMocks.stopSession.mockResolvedValue([]);
  workerMocks.cancelSession.mockResolvedValue(undefined);
  workerMocks.dispose.mockResolvedValue(undefined);
  localStorage.clear();

  modelMocks.loadTinyAsrWasm.mockResolvedValue(new ArrayBuffer(8));
  modelMocks.fetchTinyAsrManifest.mockResolvedValue(MANIFEST);
  modelMocks.fetchTinyAsrAsset.mockResolvedValue(new ArrayBuffer(8));

  getUserMedia = vi.fn(async () => createFakeStream().stream);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia },
  });
  Object.defineProperty(window, "isSecureContext", {
    configurable: true,
    value: true,
  });
  vi.stubGlobal("AudioContext", MockAudioContext);
  vi.stubGlobal("AudioWorkletNode", MockAudioWorkletNode);
  vi.stubGlobal("Worker", class {});
  vi.stubGlobal("DecompressionStream", class {});
  fetchSpy = vi.fn();
  vi.stubGlobal("fetch", fetchSpy);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (navigator as unknown as Record<string, unknown>).mediaDevices;
});

async function startHook(
  onFinalTranscript = vi.fn(),
  language: VoiceLanguageSelection = "en",
) {
  const hook = renderHook(() =>
    useVoiceDictation({ onFinalTranscript }),
  );
  if (language !== "auto") {
    act(() => {
      hook.result.current.setLanguage(language);
    });
  }
  await act(async () => {
    await hook.result.current.start();
  });
  return { ...hook, onFinalTranscript };
}

async function feedAudioChunks(
  count: number,
  value = 0.2,
) {
  await act(async () => {
    const node = audioNodes[0];
    for (let index = 0; index < count; index += 1) {
      node.port.onmessage?.({
        data: new Float32Array(640).fill(value),
      } as MessageEvent<Float32Array>);
    }
    await Promise.resolve();
  });
}

describe("useVoiceDictation", () => {
  it("loads runtime/model lazily, requests raw mic, and forwards 640-sample audio", async () => {
    const { result, onFinalTranscript } = await startHook();

    expect(result.current.status).toBe("listening");
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    expect(modelMocks.loadTinyAsrWasm).toHaveBeenCalledTimes(1);
    expect(modelMocks.fetchTinyAsrManifest).toHaveBeenCalledTimes(1);
    expect(modelMocks.fetchTinyAsrAsset).toHaveBeenCalledTimes(2);
    expect(workerMocks.initRuntime).toHaveBeenCalledWith(expect.any(ArrayBuffer));
    expect(workerMocks.loadModel).toHaveBeenCalledWith(
      "en",
      "en-ru-uk.tzf.gz",
      expect.any(ArrayBuffer),
      expect.any(ArrayBuffer),
    );
    expect(workerMocks.startSession).toHaveBeenCalledWith("en");
    expect(audioContexts).toHaveLength(1);
    expect(audioContexts[0].audioWorklet.addModule).toHaveBeenCalledWith(
      "/tinyasr/audio-worklet.js",
    );
    expect(audioContexts[0].resume).toHaveBeenCalled();
    expect(audioContexts[0].createAnalyser).toHaveBeenCalledTimes(1);
    expect(analyserNodes[0].fftSize).toBe(512);
    expect(analyserNodes[0].smoothingTimeConstant).toBe(0.75);
    expect(gainNodes[0].gain.value).toBe(0);
    expect(audioSources[0].connect).toHaveBeenCalledWith(audioNodes[0]);
    expect(audioSources[0].connect).toHaveBeenCalledWith(analyserNodes[0]);
    expect(analyserNodes[0].connect).toHaveBeenCalledWith(gainNodes[0]);
    expect(gainNodes[0].connect).toHaveBeenCalledWith(
      audioContexts[0].destination,
    );
    expect(result.current.analyser).toBe(analyserNodes[0]);
    expect(onFinalTranscript).not.toHaveBeenCalled();

    const node = audioNodes[0];
    act(() => {
      node.port.onmessage?.({
        data: new Float32Array(640).fill(0.1),
      } as MessageEvent<Float32Array>);
    });
    expect(workerMocks.sendAudio).toHaveBeenCalledTimes(1);
    const sent = workerMocks.sendAudio.mock.calls[0][0] as ArrayBuffer;
    expect(sent.byteLength).toBe(640 * 4);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("updates partial preview and finalizes committed words on Stop", async () => {
    workerMocks.stopSession.mockResolvedValue([
      {
        type: "commit",
        words: [
          { text: "Hello", start: 0, end: 0.2 },
          { text: "world", start: 0.2, end: 0.4 },
        ],
      },
    ]);
    const { result, onFinalTranscript } = await startHook();
    const client = workerMocks.instances[0];

    act(() => {
      client.onEvents?.([
        {
          type: "partial",
          open: [{ text: "Hel", start: 0, end: 0.1 }],
          tail: [{ text: "lo", start: 0.1, end: 0.2, join: true }],
        },
      ]);
    });
    expect(result.current.partialText).toBe("Hello");

    await act(async () => {
      await result.current.stop();
    });

    expect(onFinalTranscript).toHaveBeenCalledWith("Hello world");
    expect(result.current.status).toBe("idle");
    expect(result.current.partialText).toBe("");
    expect(workerMocks.stopSession).toHaveBeenCalledTimes(1);
  });

  it("replaces committed/partial text on replace events", async () => {
    workerMocks.stopSession.mockResolvedValue([]);
    const { result, onFinalTranscript } = await startHook();
    const client = workerMocks.instances[0];

    act(() => {
      client.onEvents?.([
        { type: "commit", words: [{ text: "wrong", start: 0, end: 0.2 }] },
        {
          type: "partial",
          open: [{ text: "draft", start: 0.3, end: 0.4 }],
          tail: [],
        },
        {
          type: "replace",
          words: [
            { text: "corrected", start: 0, end: 0.2 },
            { text: "text", start: 0.2, end: 0.4 },
          ],
        },
      ]);
    });
    expect(result.current.partialText).toBe("corrected text");

    await act(async () => {
      await result.current.stop();
    });
    expect(onFinalTranscript).toHaveBeenCalledWith("corrected text");
  });

  it("discards transcript, stops tracks and closes AudioContext on Cancel", async () => {
    const fake = createFakeStream();
    getUserMedia.mockResolvedValueOnce(fake.stream);
    const { result, onFinalTranscript } = await startHook();
    const client = workerMocks.instances[0];

    act(() => {
      client.onEvents?.([
        {
          type: "partial",
          open: [{ text: "discard me", start: 0, end: 0.5 }],
          tail: [],
        },
      ]);
    });
    expect(result.current.partialText).toBe("discard me");

    await act(async () => {
      await result.current.cancel();
    });

    expect(result.current.status).toBe("idle");
    expect(result.current.partialText).toBe("");
    expect(onFinalTranscript).not.toHaveBeenCalled();
    expect(workerMocks.cancelSession).toHaveBeenCalledTimes(1);
    expect(fake.track.stop).toHaveBeenCalledTimes(1);
    expect(audioContexts[0].close).toHaveBeenCalledTimes(1);
    expect(audioNodes[0].port.close).toHaveBeenCalled();
    expect(analyserNodes[0].disconnect).toHaveBeenCalledTimes(1);
    expect(gainNodes[0].disconnect).toHaveBeenCalledTimes(1);
    expect(result.current.analyser).toBeNull();
  });

  it("shows a friendly permission error without loading runtime or models", async () => {
    getUserMedia.mockRejectedValueOnce(
      Object.assign(new Error("denied"), { name: "NotAllowedError" }),
    );
    const { result } = renderHook(() =>
      useVoiceDictation({ onFinalTranscript: vi.fn() }),
    );

    await act(async () => {
      await result.current.start();
    });

    expect(result.current.status).toBe("error");
    expect(result.current.error).toMatchObject({
      kind: "permission",
    });
    expect(result.current.error?.message).toMatch(/permission was denied/i);
    expect(modelMocks.loadTinyAsrWasm).not.toHaveBeenCalled();
    expect(modelMocks.fetchTinyAsrManifest).not.toHaveBeenCalled();
    expect(workerMocks.instances).toHaveLength(0);
  });

  it("stops all tracks and closes AudioContext when finishing a session", async () => {
    const fake = createFakeStream();
    getUserMedia.mockResolvedValueOnce(fake.stream);
    workerMocks.stopSession.mockResolvedValue([
      {
        type: "commit",
        words: [{ text: "Done", start: 0, end: 0.2 }],
      },
    ]);
    const { result } = await startHook();

    expect(fake.track.stop).not.toHaveBeenCalled();
    await act(async () => {
      await result.current.stop();
    });

    expect(fake.track.stop).toHaveBeenCalledTimes(1);
    expect(audioContexts[0].close).toHaveBeenCalledTimes(1);
    expect(audioNodes[0].port.close).toHaveBeenCalled();
    expect(audioSources[0].disconnect).toHaveBeenCalled();
    expect(audioNodes[0].disconnect).toHaveBeenCalled();
    expect(analyserNodes[0].disconnect).toHaveBeenCalledTimes(1);
    expect(gainNodes[0].disconnect).toHaveBeenCalledTimes(1);
    expect(result.current.analyser).toBeNull();
  });

  it("retries a failed model download and then starts listening", async () => {
    let failedOnce = false;
    modelMocks.fetchTinyAsrAsset.mockImplementation(async (url: string) => {
      if (String(url).endsWith("/en-ru-uk.tzf.gz") && !failedOnce) {
        failedOnce = true;
        throw new TinyAsrModelError(
          "DOWNLOAD_FAILED",
          "Could not download the TinyASR model (HTTP 503).",
        );
      }
      return new ArrayBuffer(8);
    });
    const first = createFakeStream();
    const second = createFakeStream();
    getUserMedia
      .mockResolvedValueOnce(first.stream)
      .mockResolvedValueOnce(second.stream);

    const { result } = renderHook(() =>
      useVoiceDictation({ onFinalTranscript: vi.fn() }),
    );
    act(() => {
      result.current.setLanguage("en");
    });

    await act(async () => {
      await result.current.start();
    });

    expect(result.current.status).toBe("error");
    expect(result.current.error).toMatchObject({
      kind: "model-download",
    });
    expect(result.current.error?.message).toMatch(/HTTP 503/);
    expect(first.track.stop).toHaveBeenCalledTimes(1);
    expect(workerMocks.terminate).toHaveBeenCalled();

    await act(async () => {
      await result.current.retry();
    });

    expect(result.current.status).toBe("listening");
    expect(result.current.error).toBeNull();
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(workerMocks.instances).toHaveLength(2);
    expect(workerMocks.loadModel).toHaveBeenCalledTimes(1);
  });

  it("can select Hindi and persists the language across sessions", async () => {
    const { result } = renderHook(() =>
      useVoiceDictation({ onFinalTranscript: vi.fn() }),
    );

    act(() => {
      result.current.setLanguage("hi");
    });
    expect(result.current.language).toBe("hi");

    await act(async () => {
      await result.current.start();
    });

    expect(workerMocks.loadModel).toHaveBeenCalledWith(
      "hi",
      "hi-mr-ur.tzf.gz",
      expect.any(ArrayBuffer),
      expect.any(ArrayBuffer),
    );
    expect(workerMocks.startSession).toHaveBeenCalledWith("hi");
    const fetchedUrls = modelMocks.fetchTinyAsrAsset.mock.calls.map(
      ([url]) => String(url),
    );
    expect(fetchedUrls.some((url) => url.endsWith("/hi-mr-ur.tzf.gz"))).toBe(
      true,
    );
    expect(fetchedUrls.some((url) => url.includes("tinylid"))).toBe(false);
    expect(workerMocks.loadTinylid).not.toHaveBeenCalled();
    expect(workerMocks.detectLanguage).not.toHaveBeenCalled();
  });

  it("falls back to browser-processed microphone audio after 2s of silence", async () => {
    const raw = createFakeStream();
    const processed = createFakeStream();
    getUserMedia
      .mockResolvedValueOnce(raw.stream)
      .mockResolvedValueOnce(processed.stream);
    const { result } = await startHook();

    const node = audioNodes[0];
    act(() => {
      for (let index = 0; index < 50; index += 1) {
        node.port.onmessage?.({
          data: new Float32Array(640),
        } as MessageEvent<Float32Array>);
      }
    });

    await waitFor(() =>
      expect(getUserMedia).toHaveBeenLastCalledWith({ audio: true }),
    );
    await waitFor(() => expect(audioContexts).toHaveLength(2));
    expect(raw.track.stop).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe("listening");
  });

  it("cleans up microphone and worker on unmount", async () => {
    const fake = createFakeStream();
    getUserMedia.mockResolvedValueOnce(fake.stream);
    const { unmount } = await startHook();

    unmount();

    expect(fake.track.stop).toHaveBeenCalledTimes(1);
    expect(audioContexts[0].close).toHaveBeenCalledTimes(1);
    expect(analyserNodes[0].disconnect).toHaveBeenCalledTimes(1);
    expect(gainNodes[0].disconnect).toHaveBeenCalledTimes(1);
    expect(workerMocks.terminate).toHaveBeenCalledTimes(1);
  });

  it("defaults to Auto, loads TinyLID helper + VAD + fallback model only, and detects language", async () => {
    const { result } = await startHook(vi.fn(), "auto");

    expect(result.current.language).toBe("auto");
    expect(result.current.status).toBe("listening");
    expect(result.current.detectionStatus).toBe("detecting");
    expect(result.current.activeLanguage).toBe("en");
    expect(workerMocks.loadTinylid).toHaveBeenCalledTimes(1);
    expect(workerMocks.loadModel).toHaveBeenCalledWith(
      "en",
      "en-ru-uk.tzf.gz",
      expect.any(ArrayBuffer),
      undefined,
    );

    const fetchedUrls = modelMocks.fetchTinyAsrAsset.mock.calls.map(
      ([url]) => String(url),
    );
    expect(fetchedUrls.some((url) => url.endsWith("/tinylid.bin.gz"))).toBe(
      true,
    );
    expect(
      fetchedUrls.some((url) => url.endsWith("/silero_vad.onnx.gz")),
    ).toBe(true);
    expect(fetchedUrls.some((url) => url.endsWith("/en-ru-uk.tzf.gz"))).toBe(
      true,
    );
    expect(fetchedUrls.some((url) => url.endsWith("/hi-mr-ur.tzf.gz"))).toBe(
      false,
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("reports separate progress for detection helpers and the selected ASR model", async () => {
    let resolveTinylid!: (value: ArrayBuffer) => void;
    let resolveModel!: (value: ArrayBuffer) => void;
    const tinylidPromise = new Promise<ArrayBuffer>((resolve) => {
      resolveTinylid = resolve;
    });
    const modelPromise = new Promise<ArrayBuffer>((resolve) => {
      resolveModel = resolve;
    });
    modelMocks.fetchTinyAsrAsset.mockImplementation((url: string) => {
      if (String(url).endsWith("/tinylid.bin.gz")) return tinylidPromise;
      if (String(url).endsWith("/silero_vad.onnx.gz")) {
        return Promise.resolve(new ArrayBuffer(8));
      }
      if (String(url).endsWith("/en-ru-uk.tzf.gz")) return modelPromise;
      return Promise.resolve(new ArrayBuffer(8));
    });

    const { result } = renderHook(() =>
      useVoiceDictation({ onFinalTranscript: vi.fn() }),
    );
    let startPromise!: Promise<void>;
    act(() => {
      startPromise = result.current.start();
    });

    await waitFor(() =>
      expect(result.current.progressLabel).toBe(
        "Downloading language detection helper",
      ),
    );
    expect(result.current.progress).not.toBeNull();

    await act(async () => {
      resolveTinylid(new ArrayBuffer(8));
      await Promise.resolve();
    });
    await waitFor(() =>
      expect(result.current.progressLabel).toBe("Downloading English model"),
    );

    await act(async () => {
      resolveModel(new ArrayBuffer(8));
      await startPromise;
    });
    expect(result.current.status).toBe("listening");
    expect(result.current.progress).toBeNull();
  });

  it("uses confidence thresholds at 1s and 2s checkpoints", async () => {
    workerMocks.detectLanguage
      .mockResolvedValueOnce({
        detected: true,
        language: "en",
        probability: 0.84,
      })
      .mockResolvedValueOnce({
        detected: true,
        language: "en",
        probability: 0.75,
      });
    const { result } = await startHook(vi.fn(), "auto");

    await feedAudioChunks(25);
    await waitFor(() =>
      expect(workerMocks.detectLanguage).toHaveBeenCalledTimes(1),
    );
    expect(result.current.detectionStatus).toBe("detecting");
    expect(result.current.detectedLanguage).toBeNull();

    await feedAudioChunks(25);
    await waitFor(() =>
      expect(workerMocks.detectLanguage).toHaveBeenCalledTimes(2),
    );
    await waitFor(() =>
      expect(result.current.detectionStatus).toBe("detected"),
    );
    expect(result.current.detectedLanguage).toBe("en");
    expect(localStorage.getItem("agentos.tinyasr.lastDetectedLanguage")).toBe(
      "en",
    );
  });

  it("accepts 0.85 at the 1s checkpoint", async () => {
    workerMocks.detectLanguage.mockResolvedValueOnce({
      detected: true,
      language: "en",
      probability: 0.85,
    });
    const { result } = await startHook(vi.fn(), "auto");

    await feedAudioChunks(25);
    await waitFor(() =>
      expect(result.current.detectionStatus).toBe("detected"),
    );
    expect(result.current.detectedLanguage).toBe("en");
  });

  it("accepts 0.60 at the 5s checkpoint after lower earlier probabilities", async () => {
    workerMocks.detectLanguage
      .mockResolvedValueOnce({
        detected: true,
        language: "en",
        probability: 0.84,
      })
      .mockResolvedValueOnce({
        detected: true,
        language: "en",
        probability: 0.74,
      })
      .mockResolvedValueOnce({
        detected: true,
        language: "en",
        probability: 0.6,
      });
    const { result } = await startHook(vi.fn(), "auto");

    await feedAudioChunks(25);
    await waitFor(() =>
      expect(workerMocks.detectLanguage).toHaveBeenCalledTimes(1),
    );
    expect(result.current.detectionStatus).toBe("detecting");

    await feedAudioChunks(25);
    await waitFor(() =>
      expect(workerMocks.detectLanguage).toHaveBeenCalledTimes(2),
    );
    expect(result.current.detectionStatus).toBe("detecting");

    await feedAudioChunks(75);
    await waitFor(() =>
      expect(workerMocks.detectLanguage).toHaveBeenCalledTimes(3),
    );
    await waitFor(() =>
      expect(result.current.detectionStatus).toBe("detected"),
    );
    expect(result.current.detectedLanguage).toBe("en");
  });

  it("switches models after more audio and replays buffered PCM from the start", async () => {
    const sentSamples: number[] = [];
    workerMocks.sendAudio.mockImplementation((buffer: ArrayBuffer) => {
      sentSamples.push(new Float32Array(buffer)[0]);
    });
    workerMocks.detectLanguage
      .mockResolvedValueOnce({
        detected: true,
        language: "hi",
        probability: 0.8,
      })
      .mockResolvedValueOnce({
        detected: true,
        language: "hi",
        probability: 0.8,
      });
    const { result } = await startHook(vi.fn(), "auto");

    await feedAudioChunks(25, 0.25);
    await waitFor(() =>
      expect(workerMocks.detectLanguage).toHaveBeenCalledTimes(1),
    );
    expect(result.current.activeLanguage).toBe("en");
    expect(workerMocks.loadModel).toHaveBeenCalledTimes(1);

    await feedAudioChunks(25, 0.5);
    await waitFor(() =>
      expect(workerMocks.detectLanguage).toHaveBeenCalledTimes(2),
    );
    await waitFor(() =>
      expect(result.current.activeLanguage).toBe("hi"),
    );

    expect(result.current.detectedLanguage).toBe("hi");
    expect(workerMocks.loadModel).toHaveBeenCalledWith(
      "hi",
      "hi-mr-ur.tzf.gz",
      expect.any(ArrayBuffer),
      undefined,
    );
    expect(workerMocks.cancelSession).toHaveBeenCalled();
    expect(workerMocks.startSession).toHaveBeenLastCalledWith("hi");
    expect(sentSamples).toHaveLength(100);
    expect(sentSamples.slice(50)).toEqual(sentSamples.slice(0, 50));
    expect(sentSamples.slice(50, 75).every((value) => value === 0.25)).toBe(
      true,
    );
    expect(sentSamples.slice(75).every((value) => value === 0.5)).toBe(true);
  });

  it("keeps buffered audio captured while the switched model is loading", async () => {
    const sentSamples: number[] = [];
    workerMocks.sendAudio.mockImplementation((buffer: ArrayBuffer) => {
      sentSamples.push(new Float32Array(buffer)[0]);
    });
    let resolveHindiModel!: (value: ArrayBuffer) => void;
    let markHindiFetchStarted!: () => void;
    const hindiFetchStarted = new Promise<void>((resolve) => {
      markHindiFetchStarted = resolve;
    });
    modelMocks.fetchTinyAsrAsset.mockImplementation((url: string) => {
      if (String(url).endsWith("/hi-mr-ur.tzf.gz")) {
        return new Promise<ArrayBuffer>((resolve) => {
          resolveHindiModel = resolve;
          markHindiFetchStarted();
        });
      }
      return Promise.resolve(new ArrayBuffer(8));
    });
    workerMocks.detectLanguage.mockResolvedValue({
      detected: true,
      language: "hi",
      probability: 0.95,
    });
    const { result } = await startHook(vi.fn(), "auto");

    await feedAudioChunks(25, 0.25);
    await waitFor(() =>
      expect(workerMocks.detectLanguage).toHaveBeenCalledTimes(1),
    );
    await hindiFetchStarted;
    expect(sentSamples).toHaveLength(25);

    await feedAudioChunks(5, 0.5);
    expect(sentSamples).toHaveLength(25);

    await act(async () => {
      resolveHindiModel(new ArrayBuffer(8));
    });
    await waitFor(() =>
      expect(result.current.activeLanguage).toBe("hi"),
    );

    expect(sentSamples).toHaveLength(55);
    expect(sentSamples.slice(25, 50).every((value) => value === 0.25)).toBe(
      true,
    );
    expect(sentSamples.slice(50).every((value) => value === 0.5)).toBe(true);
  });

  it("retains the fallback when detection finds no speech", async () => {
    workerMocks.detectLanguage.mockResolvedValue({
      detected: false,
      language: null,
      probability: 0,
    });
    workerMocks.stopSession.mockResolvedValue([
      { type: "commit", words: [{ text: "fallback text", start: 0, end: 1 }] },
    ]);
    const { result, onFinalTranscript } = await startHook(vi.fn(), "auto");

    await feedAudioChunks(25);
    await waitFor(() =>
      expect(workerMocks.detectLanguage).toHaveBeenCalledTimes(1),
    );
    expect(result.current.activeLanguage).toBe("en");

    await act(async () => {
      await result.current.stop();
    });
    expect(workerMocks.loadModel).toHaveBeenCalledTimes(1);
    expect(onFinalTranscript).toHaveBeenCalledWith("fallback text");
  });

  it("retains the fallback on low confidence below 0.40 at Stop", async () => {
    workerMocks.detectLanguage.mockResolvedValue({
      detected: true,
      language: "hi",
      probability: 0.39,
    });
    workerMocks.stopSession.mockResolvedValue([
      { type: "commit", words: [{ text: "english fallback", start: 0, end: 1 }] },
    ]);
    const { result, onFinalTranscript } = await startHook(vi.fn(), "auto");

    await feedAudioChunks(25);
    await waitFor(() =>
      expect(workerMocks.detectLanguage).toHaveBeenCalledTimes(1),
    );
    expect(result.current.activeLanguage).toBe("en");

    await act(async () => {
      await result.current.stop();
    });
    await waitFor(() =>
      expect(workerMocks.detectLanguage).toHaveBeenCalledTimes(2),
    );
    expect(workerMocks.loadModel).toHaveBeenCalledTimes(1);
    expect(onFinalTranscript).toHaveBeenCalledWith("english fallback");
  });

  it("manual override switches immediately, replays and disables automatic detection", async () => {
    const { result } = await startHook(vi.fn(), "auto");
    await feedAudioChunks(10, 0.15);

    act(() => {
      result.current.setLanguage("hi");
    });
    await waitFor(() =>
      expect(result.current.activeLanguage).toBe("hi"),
    );

    expect(result.current.language).toBe("hi");
    expect(result.current.detectionStatus).toBe("manual");
    expect(localStorage.getItem("agentos.tinyasr.manualLanguage")).toBe("hi");
    expect(workerMocks.loadModel).toHaveBeenLastCalledWith(
      "hi",
      "hi-mr-ur.tzf.gz",
      expect.any(ArrayBuffer),
      undefined,
    );
    expect(workerMocks.startSession).toHaveBeenLastCalledWith("hi");
    expect(workerMocks.sendAudio).toHaveBeenCalledTimes(20);

    await feedAudioChunks(40);
    expect(workerMocks.detectLanguage).not.toHaveBeenCalled();
  });

  it("cancels cleanly during an in-flight detection", async () => {
    let resolveDetection!: (value: TinyAsrLanguageDetection) => void;
    const detection = new Promise<TinyAsrLanguageDetection>((resolve) => {
      resolveDetection = resolve;
    });
    workerMocks.detectLanguage.mockReturnValueOnce(detection);
    const fake = createFakeStream();
    getUserMedia.mockResolvedValueOnce(fake.stream);
    const { result, onFinalTranscript } = await startHook(vi.fn(), "auto");

    await feedAudioChunks(25);
    await waitFor(() =>
      expect(workerMocks.detectLanguage).toHaveBeenCalledTimes(1),
    );

    await act(async () => {
      await result.current.cancel();
    });
    expect(result.current.status).toBe("idle");
    expect(result.current.partialText).toBe("");
    expect(fake.track.stop).toHaveBeenCalledTimes(1);
    expect(audioContexts[0].close).toHaveBeenCalledTimes(1);
    expect(workerMocks.cancelSession).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveDetection({
        detected: true,
        language: "hi",
        probability: 0.95,
      });
      await Promise.resolve();
    });
    expect(result.current.status).toBe("idle");
    expect(result.current.activeLanguage).toBeNull();
    expect(onFinalTranscript).not.toHaveBeenCalled();
    expect(workerMocks.loadModel).toHaveBeenCalledTimes(1);
  });

  it("surfaces worker runtime failure and cleans up", async () => {
    workerMocks.initRuntime.mockRejectedValueOnce(new Error("wasm init failed"));
    const fake = createFakeStream();
    getUserMedia.mockResolvedValueOnce(fake.stream);
    const { result } = renderHook(() =>
      useVoiceDictation({ onFinalTranscript: vi.fn() }),
    );
    act(() => {
      result.current.setLanguage("en");
    });

    await act(async () => {
      await result.current.start();
    });

    expect(result.current.status).toBe("error");
    expect(result.current.error).toMatchObject({ kind: "runtime" });
    expect(result.current.error?.message).toMatch(/wasm init failed/);
    expect(fake.track.stop).toHaveBeenCalledTimes(1);
    expect(workerMocks.terminate).toHaveBeenCalled();
    expect(result.current.activeLanguage).toBeNull();
  });

  it("keeps TinyLID and the active speech model loaded across recording sessions", async () => {
    workerMocks.detectLanguage.mockResolvedValue({
      detected: true,
      language: "en",
      probability: 0.9,
    });
    workerMocks.stopSession.mockResolvedValue([
      { type: "commit", words: [{ text: "one", start: 0, end: 0.5 }] },
    ]);
    const { result } = await startHook(vi.fn(), "auto");

    await feedAudioChunks(25);
    await waitFor(() =>
      expect(result.current.detectionStatus).toBe("detected"),
    );
    await act(async () => {
      await result.current.stop();
    });
    expect(result.current.status).toBe("idle");

    await act(async () => {
      await result.current.start();
    });
    expect(result.current.status).toBe("listening");
    expect(workerMocks.loadTinylid).toHaveBeenCalledTimes(1);
    expect(workerMocks.loadModel).toHaveBeenCalledTimes(1);
    expect(workerMocks.startSession).toHaveBeenCalledTimes(2);
    const tinylidFetches = modelMocks.fetchTinyAsrAsset.mock.calls.filter(
      ([url]) => String(url).endsWith("/tinylid.bin.gz"),
    );
    expect(tinylidFetches).toHaveLength(1);
  });

  it("uses a final best guess at 0.40 when no earlier checkpoint was confident", async () => {
    workerMocks.detectLanguage.mockResolvedValueOnce({
      detected: true,
      language: "hi",
      probability: 0.4,
    });
    workerMocks.stopSession.mockResolvedValue([
      { type: "commit", words: [{ text: "hindi text", start: 0, end: 1 }] },
    ]);
    const { result, onFinalTranscript } = await startHook(vi.fn(), "auto");

    await feedAudioChunks(10);
    expect(workerMocks.detectLanguage).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.stop();
    });

    expect(workerMocks.detectLanguage).toHaveBeenCalledTimes(1);
    expect(workerMocks.loadModel).toHaveBeenLastCalledWith(
      "hi",
      "hi-mr-ur.tzf.gz",
      expect.any(ArrayBuffer),
      undefined,
    );
    expect(workerMocks.startSession).toHaveBeenLastCalledWith("hi");
    expect(onFinalTranscript).toHaveBeenCalledWith("hindi text");
  });

  it("handles speech model download failure during auto language switch", async () => {
    let rejectHindi: ((error: unknown) => void) | null = null;
    modelMocks.fetchTinyAsrAsset.mockImplementation((url: string) => {
      if (String(url).endsWith("/hi-mr-ur.tzf.gz")) {
        return new Promise((_resolve, reject) => {
          rejectHindi = reject;
        });
      }
      return Promise.resolve(new ArrayBuffer(8));
    });
    workerMocks.detectLanguage.mockResolvedValue({
      detected: true,
      language: "hi",
      probability: 0.95,
    });
    const fake = createFakeStream();
    getUserMedia.mockResolvedValueOnce(fake.stream);
    const { result } = await startHook(vi.fn(), "auto");

    await feedAudioChunks(25);
    await waitFor(() => expect(rejectHindi).not.toBeNull());
    await act(async () => {
      rejectHindi?.(
        new TinyAsrModelError(
          "DOWNLOAD_FAILED",
          "Could not download the TinyASR model (HTTP 503).",
        ),
      );
    });

    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current.error).toMatchObject({ kind: "model-download" });
    expect(result.current.error?.message).toMatch(/HTTP 503/);
    expect(fake.track.stop).toHaveBeenCalledTimes(1);
    expect(audioContexts[0].close).toHaveBeenCalledTimes(1);
    expect(workerMocks.terminate).toHaveBeenCalled();
    expect(result.current.activeLanguage).toBeNull();
  });
});
