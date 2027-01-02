import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";

import { afterEach, describe, expect, it, vi } from "vitest";

import type {
  TinyAsrWorkerRequest,
  TinyAsrWorkerResponse,
} from "./tinyasr-protocol";

const WORKER_SOURCE = readFileSync(
  path.resolve(process.cwd(), "public/tinyasr/tinyasr.worker.js"),
  "utf8",
);

interface Harness {
  receive: (request: TinyAsrWorkerRequest) => void;
  waitFor: (
    predicate: (message: TinyAsrWorkerResponse) => boolean,
  ) => Promise<TinyAsrWorkerResponse>;
}

function loadWorker(options: {
  webAssembly?: typeof WebAssembly;
  decompressionStream?: typeof DecompressionStream;
} = {}): Harness {
  const responses: TinyAsrWorkerResponse[] = [];
  const waiters: Array<{
    predicate: (message: TinyAsrWorkerResponse) => boolean;
    resolve: (message: TinyAsrWorkerResponse) => void;
  }> = [];

  const scope: {
    onmessage: ((event: { data: TinyAsrWorkerRequest }) => void) | null;
    postMessage: (message: TinyAsrWorkerResponse) => void;
  } = {
    onmessage: null,
    postMessage(message) {
      const waiterIndex = waiters.findIndex((waiter) =>
        waiter.predicate(message),
      );
      if (waiterIndex !== -1) {
        const [waiter] = waiters.splice(waiterIndex, 1);
        waiter.resolve(message);
        return;
      }
      responses.push(message);
    },
  };

  const context = vm.createContext({
    self: scope,
    WebAssembly: options.webAssembly ?? WebAssembly,
    TextDecoder,
    TextEncoder,
    Response,
    Blob,
    DecompressionStream:
      options.decompressionStream ?? DecompressionStream,
    performance,
  });
  vm.runInContext(WORKER_SOURCE, context);

  return {
    receive(request) {
      scope.onmessage?.({ data: request });
    },
    waitFor(predicate) {
      const responseIndex = responses.findIndex(predicate);
      if (responseIndex !== -1) {
        return Promise.resolve(responses.splice(responseIndex, 1)[0]);
      }
      return new Promise((resolve) => {
        waiters.push({ predicate, resolve });
      });
    },
  };
}

let nextRequestId = 1;

async function sendRequest(
  harness: Harness,
  request: TinyAsrWorkerRequest extends infer R
    ? R extends { id: number }
      ? Omit<R, "id">
      : never
    : never,
): Promise<TinyAsrWorkerResponse> {
  const id = nextRequestId;
  nextRequestId += 1;
  harness.receive({ ...request, id } as TinyAsrWorkerRequest);
  return harness.waitFor((message) => message.id === id);
}

afterEach(() => {
  vi.restoreAllMocks();
  nextRequestId = 1;
});

describe("TinyASR worker script initialization", () => {
  it("initializes the real official relaxed-SIMD WASM and reports runtime version 10", async () => {
    const wasmPath = path.resolve(
      process.cwd(),
      "public/tinyasr/tinyasr-relaxed.wasm",
    );
    const file = readFileSync(wasmPath);
    const wasm = file.buffer.slice(
      file.byteOffset,
      file.byteOffset + file.byteLength,
    ) as ArrayBuffer;
    const harness = loadWorker();

    const response = await sendRequest(harness, {
      type: "init-runtime",
      wasm,
    });

    expect(response).toEqual({
      id: 1,
      type: "runtime-ready",
      runtimeVersion: 10,
    });
  });

  it("handles model lifecycle, audio, finish, cancel and errors", async () => {
    const memory = new WebAssembly.Memory({ initial: 16 });
    let nextPointer = 8;
    let lastAudio: number[] = [];
    let lastLanguage = "";

    function allocate(size: number): number {
      const pointer = nextPointer;
      nextPointer += Math.ceil(Math.max(1, size) / 16) * 16;
      return pointer;
    }

    function writeString(value: string): number {
      const bytes = new TextEncoder().encode(`${value}\0`);
      const pointer = allocate(bytes.length);
      new Uint8Array(memory.buffer, pointer, bytes.length).set(bytes);
      return pointer;
    }

    function readCString(pointer: number): string {
      const bytes = new Uint8Array(memory.buffer);
      let end = pointer;
      while (bytes[end] !== 0) end += 1;
      return new TextDecoder().decode(bytes.subarray(pointer, end));
    }

    const calls = {
      load: 0,
      free: 0,
      sessionNew: 0,
      sessionPush: 0,
      sessionFinish: 0,
      sessionFree: 0,
      tinylidLoad: 0,
      tinylidVad: 0,
      tinylidDetect: 0,
      tinylidFree: 0,
    };
    const modelOrder: string[] = [];
    let loadShouldFail = false;
    let tinylidDetectCode = 1;
    let tinylidDetectLanguage = "hi";
    let tinylidDetectProbability = 0.92;
    let detectedCandidates = "";

    const fakeExports = {
      memory,
      tinyasr_version: () => 10,
      tinyasr_alloc: (size: number) => allocate(size),
      tinyasr_dealloc: vi.fn(),
      tinyasr_load: vi.fn(
        (
          _asr: number,
          _asrLength: number,
          _vad: number,
          _vadLength: number,
          errorPointer: number,
        ) => {
          calls.load += 1;
          modelOrder.push("load");
          if (loadShouldFail) {
            const message = new TextEncoder().encode("bad model\0");
            new Uint8Array(memory.buffer, errorPointer, message.length).set(
              message,
            );
            return 0;
          }
          return 700 + calls.load;
        },
      ),
      tinyasr_free: vi.fn(() => {
        calls.free += 1;
        modelOrder.push("free");
      }),
      tinyasr_clock: () => 42,
      tinyasr_session_new: vi.fn(
        (model: number, languagePointer: number) => {
          calls.sessionNew += 1;
          lastLanguage = readCString(languagePointer);
          return 800 + model;
        },
      ),
      tinyasr_session_push: vi.fn(
        (session: number, pcmPointer: number, samples: number) => {
          calls.sessionPush += 1;
          lastAudio = Array.from(
            new Float32Array(memory.buffer, pcmPointer, samples),
          );
          return writeString(
            JSON.stringify([
              {
                type: "partial",
                open: [{ text: "hel", start: 0, end: 0.1 }],
                tail: [{ text: "lo", start: 0.1, end: 0.2 }],
              },
              { type: "eou", at: 0.2, p: 0.7 },
            ]),
          );
        },
      ),
      tinyasr_session_finish: vi.fn((session: number) => {
        calls.sessionFinish += 1;
        expect(session).toBeGreaterThan(0);
        return writeString(
          JSON.stringify([
            {
              type: "commit",
              words: [{ text: "hello", start: 0, end: 0.2 }],
            },
          ]),
        );
      }),
      tinyasr_session_free: vi.fn(() => {
        calls.sessionFree += 1;
      }),
      tinylid_alloc: (size: number) => allocate(size),
      tinylid_dealloc: vi.fn(),
      tinylid_load: vi.fn(() => {
        calls.tinylidLoad += 1;
        return 900;
      }),
      tinylid_set_vad: vi.fn(() => {
        calls.tinylidVad += 1;
        return 0;
      }),
      tinylid_detect: vi.fn(
        (
          _model: number,
          _audio: number,
          _samples: number,
          candidatesPointer: number,
          languagePointer: number,
          _languageLength: number,
          probabilityPointer: number,
        ) => {
          calls.tinylidDetect += 1;
          detectedCandidates = readCString(candidatesPointer);
          if (tinylidDetectCode === 1) {
            const bytes = new TextEncoder().encode(
              `${tinylidDetectLanguage}\0`,
            );
            new Uint8Array(memory.buffer, languagePointer, bytes.length).set(
              bytes,
            );
            new Float32Array(memory.buffer, probabilityPointer, 1)[0] =
              tinylidDetectProbability;
          }
          return tinylidDetectCode;
        },
      ),
      tinylid_free: vi.fn(() => {
        calls.tinylidFree += 1;
      }),
    };

    class FakeModule {}
    class FakeInstance {
      exports = fakeExports;
    }
    const fakeWebAssembly = {
      Memory: WebAssembly.Memory,
      Module: FakeModule,
      Instance: FakeInstance,
    } as unknown as typeof WebAssembly;

    const harness = loadWorker({ webAssembly: fakeWebAssembly });

    const init = await sendRequest(harness, {
      type: "init-runtime",
      wasm: new ArrayBuffer(8),
    });
    expect(init).toEqual({
      id: 1,
      type: "runtime-ready",
      runtimeVersion: 10,
    });

    const tinylidLoad = await sendRequest(harness, {
      type: "load-tinylid",
      tinylidGz: new ArrayBuffer(4),
      vadGz: new ArrayBuffer(4),
    });
    expect(tinylidLoad.type).toBe("tinylid-loaded");
    expect(calls.tinylidLoad).toBe(1);
    expect(calls.tinylidVad).toBe(1);

    const duplicateTinylid = await sendRequest(harness, {
      type: "load-tinylid",
      tinylidGz: new ArrayBuffer(4),
    });
    expect(duplicateTinylid.type).toBe("tinylid-loaded");
    expect(calls.tinylidLoad).toBe(1);

    const detection = await sendRequest(harness, {
      type: "detect-language",
      pcm: new Float32Array([0.1, 0.2, 0.3, 0.4]).buffer,
    });
    expect(detection).toMatchObject({
      type: "language-detected",
      detected: true,
      language: "hi",
    });
    expect(
      (detection as { probability: number }).probability,
    ).toBeCloseTo(0.92, 5);
    expect(detectedCandidates).toBe("en,hi");
    expect(calls.tinylidDetect).toBe(1);

    tinylidDetectLanguage = "en";
    tinylidDetectProbability = 0.88;
    const englishDetection = await sendRequest(harness, {
      type: "detect-language",
      pcm: new Float32Array([0.2, 0.3]).buffer,
    });
    expect(englishDetection).toMatchObject({
      type: "language-detected",
      detected: true,
      language: "en",
    });
    expect(
      (englishDetection as { probability: number }).probability,
    ).toBeCloseTo(0.88, 5);

    tinylidDetectCode = 0;
    const noSpeech = await sendRequest(harness, {
      type: "detect-language",
      pcm: new Float32Array([0, 0, 0, 0]).buffer,
    });
    expect(noSpeech).toMatchObject({
      type: "language-detected",
      detected: false,
      language: null,
      probability: 0,
    });
    tinylidDetectCode = 1;

    // VAD is already cached by load-tinylid, so load-model can omit vadGz.
    const load = await sendRequest(harness, {
      type: "load-model",
      language: "en",
      fileName: "en-ru-uk.tzf.gz",
      modelGz: new ArrayBuffer(4),
    });
    expect(load.type).toBe("model-loaded");
    expect(calls.load).toBe(1);

    const sameModel = await sendRequest(harness, {
      type: "load-model",
      language: "en",
      fileName: "en-ru-uk.tzf.gz",
      modelGz: new ArrayBuffer(4),
    });
    expect(sameModel.type).toBe("model-loaded");
    expect(calls.load).toBe(1);

    const switchModel = await sendRequest(harness, {
      type: "load-model",
      language: "hi",
      fileName: "hi-mr-ur.tzf.gz",
      modelGz: new ArrayBuffer(4),
    });
    expect(switchModel.type).toBe("model-loaded");
    expect(calls.free).toBe(1);
    expect(calls.load).toBe(2);
    expect(modelOrder).toEqual(["load", "free", "load"]);

    const start = await sendRequest(harness, {
      type: "start-session",
      language: "hi",
    });
    expect(start).toMatchObject({ type: "session-started", language: "hi" });
    expect(lastLanguage).toBe("hi");

    const audioId = nextRequestId;
    nextRequestId += 1;
    const pcm = new Float32Array([0.25, -0.5]);
    harness.receive({ id: audioId, type: "audio", pcm: pcm.buffer });
    const events = await harness.waitFor(
      (message) => message.id === audioId && message.type === "events",
    );
    expect(lastAudio).toEqual([0.25, -0.5]);
    expect(calls.sessionPush).toBe(1);
    expect(events).toMatchObject({
      type: "events",
      events: [
        {
          type: "partial",
          open: [{ text: "hel" }],
          tail: [{ text: "lo" }],
        },
        { type: "eou", at: 0.2, p: 0.7 },
      ],
    });

    const stop = await sendRequest(harness, { type: "stop-session" });
    expect(stop).toMatchObject({
      type: "session-finished",
      events: [{ type: "commit", words: [{ text: "hello" }] }],
    });
    expect(calls.sessionFinish).toBe(1);
    expect(calls.sessionFree).toBe(1);

    await sendRequest(harness, { type: "start-session", language: "hi" });
    const cancel = await sendRequest(harness, { type: "cancel-session" });
    expect(cancel.type).toBe("session-cancelled");
    expect(calls.sessionFinish).toBe(1);
    expect(calls.sessionFree).toBe(2);

    loadShouldFail = true;
    const failedLoad = await sendRequest(harness, {
      type: "load-model",
      language: "en",
      fileName: "en-ru-uk.tzf.gz",
      modelGz: new ArrayBuffer(4),
    });
    expect(failedLoad).toMatchObject({
      type: "error",
      message: "bad model",
    });

    const dispose = await sendRequest(harness, { type: "dispose" });
    expect(dispose.type).toBe("disposed");
    expect(calls.tinylidFree).toBe(1);
  });
});
