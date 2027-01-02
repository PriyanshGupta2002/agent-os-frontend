import type {
  TinyAsrEvent,
  TinyAsrLanguageDetection,
  TinyAsrWorkerRequest,
  TinyAsrWorkerResponse,
  VoiceLanguage,
} from "./tinyasr-protocol";
import { TINYASR_WORKER_URL } from "./tinyasr-models";

export type TinyAsrWorkerRequestInput = TinyAsrWorkerRequest extends infer Request
  ? Request extends { id: number }
    ? Omit<Request, "id">
    : never
  : never;

interface PendingRequest {
  resolve: (response: TinyAsrWorkerResponse) => void;
  reject: (error: Error) => void;
}

function createDefaultWorker(): Worker {
  return new Worker(TINYASR_WORKER_URL, {
    name: "tinyasr-worker",
  });
}

export class TinyAsrWorkerClient {
  private readonly worker: Worker;
  private nextId = 1;
  private readonly pending = new Map<number, PendingRequest>();
  private disposed = false;

  onEvents?: (events: TinyAsrEvent[]) => void;
  onError?: (message: string) => void;

  constructor(worker: Worker = createDefaultWorker()) {
    this.worker = worker;
    this.worker.onmessage = (event: MessageEvent<TinyAsrWorkerResponse>) => {
      this.handleMessage(event.data);
    };
    this.worker.onerror = (event: ErrorEvent) => {
      const message = event.message || "TinyASR worker failed.";
      this.rejectAll(new Error(message));
      this.onError?.(message);
    };
    this.worker.onmessageerror = () => {
      const message = "TinyASR worker sent an unreadable message.";
      this.rejectAll(new Error(message));
      this.onError?.(message);
    };
  }

  private handleMessage(response: TinyAsrWorkerResponse): void {
    if (response.type === "events") {
      this.onEvents?.(response.events);
      return;
    }

    if (response.type === "error") {
      const error = new Error(response.message);
      if (response.id !== undefined) {
        const pending = this.pending.get(response.id);
        if (pending) {
          this.pending.delete(response.id);
          pending.reject(error);
          return;
        }
      }
      this.onError?.(response.message);
      return;
    }

    const pending = this.pending.get(response.id);
    if (!pending) return;
    this.pending.delete(response.id);
    pending.resolve(response);
  }

  private rejectAll(error: Error): void {
    for (const pending of this.pending.values()) pending.reject(error);
    this.pending.clear();
  }

  private send(
    input: TinyAsrWorkerRequestInput,
    transfer: Transferable[] = [],
  ): Promise<TinyAsrWorkerResponse> {
    if (this.disposed) {
      return Promise.reject(new Error("TinyASR worker is closed."));
    }

    const id = this.nextId;
    this.nextId += 1;
    const request = { ...input, id } as TinyAsrWorkerRequest;

    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      try {
        this.worker.postMessage(request, transfer);
      } catch (error) {
        this.pending.delete(id);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  async initRuntime(wasm: ArrayBuffer): Promise<number> {
    const response = await this.send(
      { type: "init-runtime", wasm },
      [wasm],
    );
    if (response.type !== "runtime-ready") {
      throw new Error("TinyASR runtime initialization failed.");
    }
    return response.runtimeVersion;
  }

  async loadTinylid(
    tinylidGz: ArrayBuffer,
    vadGz?: ArrayBuffer,
  ): Promise<void> {
    const transfer: Transferable[] = [tinylidGz];
    if (vadGz) transfer.push(vadGz);
    const response = await this.send(
      {
        type: "load-tinylid",
        tinylidGz,
        ...(vadGz ? { vadGz } : {}),
      },
      transfer,
    );
    if (response.type !== "tinylid-loaded") {
      throw new Error("TinyLID loading failed.");
    }
  }

  async detectLanguage(pcm: ArrayBuffer): Promise<TinyAsrLanguageDetection> {
    const response = await this.send(
      { type: "detect-language", pcm },
      [pcm],
    );
    if (response.type !== "language-detected") {
      throw new Error("TinyLID language detection failed.");
    }
    return {
      detected: response.detected,
      language: response.language,
      probability: response.probability,
    };
  }

  async loadModel(
    language: VoiceLanguage,
    fileName: string,
    modelGz: ArrayBuffer,
    vadGz?: ArrayBuffer,
  ): Promise<void> {
    const transfer: Transferable[] = [modelGz];
    if (vadGz) transfer.push(vadGz);
    const response = await this.send(
      {
        type: "load-model",
        language,
        fileName,
        modelGz,
        ...(vadGz ? { vadGz } : {}),
      },
      transfer,
    );
    if (response.type !== "model-loaded") {
      throw new Error("TinyASR model loading failed.");
    }
  }

  async startSession(language: VoiceLanguage): Promise<void> {
    const response = await this.send({ type: "start-session", language });
    if (response.type !== "session-started") {
      throw new Error("Could not start TinyASR recognition.");
    }
  }

  sendAudio(pcm: ArrayBuffer): void {
    if (this.disposed) return;
    const id = this.nextId;
    this.nextId += 1;
    const request = { id, type: "audio", pcm } as const;
    try {
      this.worker.postMessage(request, [pcm]);
    } catch {
      // A cancelled capture can race with worker teardown; drop the chunk.
    }
  }

  async stopSession(): Promise<TinyAsrEvent[]> {
    const response = await this.send({ type: "stop-session" });
    if (response.type !== "session-finished") {
      throw new Error("Could not finish TinyASR recognition.");
    }
    return response.events;
  }

  async cancelSession(): Promise<void> {
    if (this.disposed) return;
    const response = await this.send({ type: "cancel-session" });
    if (response.type !== "session-cancelled") {
      throw new Error("Could not cancel TinyASR recognition.");
    }
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    try {
      await this.send({ type: "dispose" });
    } catch {
      // The worker may already be gone during teardown.
    } finally {
      this.terminate();
    }
  }

  terminate(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.rejectAll(new Error("TinyASR worker was terminated."));
    this.worker.terminate();
  }
}
