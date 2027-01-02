import { describe, expect, it, vi } from "vitest";

import type { TinyAsrWorkerResponse } from "./tinyasr-protocol";
import { TinyAsrWorkerClient } from "./tinyasr-worker-client";

function createFakeWorker() {
  return {
    onmessage: null as ((event: MessageEvent<TinyAsrWorkerResponse>) => void) | null,
    onerror: null as ((event: ErrorEvent) => void) | null,
    onmessageerror: null as (() => void) | null,
    postMessage: vi.fn(),
    terminate: vi.fn(),
  };
}

describe("TinyAsrWorkerClient", () => {
  it("sends init with transferable WASM and resolves runtime version", async () => {
    const worker = createFakeWorker();
    const client = new TinyAsrWorkerClient(worker as unknown as Worker);
    const wasm = new ArrayBuffer(8);

    const ready = client.initRuntime(wasm);
    expect(worker.postMessage).toHaveBeenCalledWith(
      { id: 1, type: "init-runtime", wasm },
      [wasm],
    );

    worker.onmessage?.({
      data: { id: 1, type: "runtime-ready", runtimeVersion: 10 },
    } as MessageEvent<TinyAsrWorkerResponse>);

    await expect(ready).resolves.toBe(10);
  });

  it("forwards events, resolves stop events and rejects pending requests on worker errors", async () => {
    const worker = createFakeWorker();
    const client = new TinyAsrWorkerClient(worker as unknown as Worker);
    const onEvents = vi.fn();
    client.onEvents = onEvents;

    worker.onmessage?.({
      data: {
        type: "events",
        events: [{ type: "partial", open: [], tail: [] }],
      },
    } as unknown as MessageEvent<TinyAsrWorkerResponse>);
    expect(onEvents).toHaveBeenCalledWith([
      { type: "partial", open: [], tail: [] },
    ]);

    const stopped = client.stopSession();
    expect(worker.postMessage).toHaveBeenCalledWith(
      { id: 1, type: "stop-session" },
      [],
    );
    worker.onmessage?.({
      data: {
        id: 1,
        type: "session-finished",
        events: [{ type: "commit", words: [{ text: "hi", start: 0, end: 1 }] }],
      },
    } as unknown as MessageEvent<TinyAsrWorkerResponse>);
    await expect(stopped).resolves.toEqual([
      { type: "commit", words: [{ text: "hi", start: 0, end: 1 }] },
    ]);

    const started = client.startSession("hi");
    expect(worker.postMessage).toHaveBeenCalledWith(
      { id: 2, type: "start-session", language: "hi" },
      [],
    );
    worker.onmessage?.({
      data: { id: 2, type: "error", message: "bad model" },
    } as unknown as MessageEvent<TinyAsrWorkerResponse>);
    await expect(started).rejects.toThrow("bad model");
  });

  it("loads TinyLID, detects language and loads models with optional VAD transfer", async () => {
    const worker = createFakeWorker();
    const client = new TinyAsrWorkerClient(worker as unknown as Worker);
    const tinylid = new ArrayBuffer(4);
    const vad = new ArrayBuffer(4);

    const loading = client.loadTinylid(tinylid, vad);
    expect(worker.postMessage).toHaveBeenCalledWith(
      {
        id: 1,
        type: "load-tinylid",
        tinylidGz: tinylid,
        vadGz: vad,
      },
      [tinylid, vad],
    );
    worker.onmessage?.({
      data: { id: 1, type: "tinylid-loaded" },
    } as unknown as MessageEvent<TinyAsrWorkerResponse>);
    await expect(loading).resolves.toBeUndefined();

    const pcm = new ArrayBuffer(16);
    const detecting = client.detectLanguage(pcm);
    expect(worker.postMessage).toHaveBeenLastCalledWith(
      { id: 2, type: "detect-language", pcm },
      [pcm],
    );
    worker.onmessage?.({
      data: {
        id: 2,
        type: "language-detected",
        detected: true,
        language: "hi",
        probability: 0.91,
      },
    } as unknown as MessageEvent<TinyAsrWorkerResponse>);
    await expect(detecting).resolves.toEqual({
      detected: true,
      language: "hi",
      probability: 0.91,
    });

    const model = new ArrayBuffer(8);
    const modelLoading = client.loadModel("hi", "hi-mr-ur.tzf.gz", model);
    expect(worker.postMessage).toHaveBeenLastCalledWith(
      {
        id: 3,
        type: "load-model",
        language: "hi",
        fileName: "hi-mr-ur.tzf.gz",
        modelGz: model,
      },
      [model],
    );
    worker.onmessage?.({
      data: {
        id: 3,
        type: "model-loaded",
        language: "hi",
        fileName: "hi-mr-ur.tzf.gz",
      },
    } as unknown as MessageEvent<TinyAsrWorkerResponse>);
    await expect(modelLoading).resolves.toBeUndefined();
  });

  it("terminates the worker and rejects pending requests", async () => {
    const worker = createFakeWorker();
    const client = new TinyAsrWorkerClient(worker as unknown as Worker);

    const started = client.startSession("en");
    client.terminate();

    expect(worker.terminate).toHaveBeenCalledTimes(1);
    await expect(started).rejects.toThrow(/terminated/i);
    await expect(client.cancelSession()).resolves.toBeUndefined();
  });
});
