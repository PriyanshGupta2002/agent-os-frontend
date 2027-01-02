import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";

import { describe, expect, it } from "vitest";

const WORKLET_SOURCE = readFileSync(
  path.resolve(process.cwd(), "public/tinyasr/audio-worklet.js"),
  "utf8",
);

interface WorkletHarness {
  Processor: new () => {
    port: { postMessage: (chunk: Float32Array, transfer?: Transferable[]) => void };
    process: (inputs: Float32Array[][]) => boolean;
  };
  registeredName: string;
}

function createWorkletHarness(sampleRate: number): WorkletHarness {
  let registeredName = "";
  let registeredProcessor:
    | (new () => {
        port: {
          postMessage: (chunk: Float32Array, transfer?: Transferable[]) => void;
        };
        process: (inputs: Float32Array[][]) => boolean;
      })
    | null = null;

  const context = vm.createContext({
    sampleRate,
    Float32Array,
    AudioWorkletProcessor: class {
      port: {
        postMessage: (chunk: Float32Array, transfer?: Transferable[]) => void;
      } = {
        postMessage: () => undefined,
      };
    },
    registerProcessor(name: string, processor: unknown) {
      registeredName = name;
      registeredProcessor = processor as typeof registeredProcessor;
    },
  });

  vm.runInNewContext(
    `${WORKLET_SOURCE}\n;globalThis.__TinyAsrAudioProcessor = TinyAsrAudioProcessor;`,
    context,
  );

  if (!registeredProcessor) throw new Error("Worklet processor was not registered.");
  return {
    Processor: registeredProcessor,
    registeredName,
  };
}

function feedConstantSignal(
  processor: WorkletHarness["Processor"] extends new () => infer P
    ? P
    : never,
  sampleRate: number,
  seconds: number,
) {
  const emitted: Float32Array[] = [];
  const transfers: Transferable[][] = [];
  processor.port.postMessage = (chunk: Float32Array, transfer?: Transferable[]) => {
    emitted.push(new Float32Array(chunk));
    transfers.push(transfer ?? []);
  };

  const blockSize = 128;
  const totalBlocks = Math.ceil((sampleRate * seconds) / blockSize);
  for (let blockIndex = 0; blockIndex < totalBlocks; blockIndex += 1) {
    const block = new Float32Array(blockSize).fill(0.5);
    processor.process([[block]]);
  }

  return { emitted, transfers };
}

describe("TinyASR static AudioWorklet processor", () => {
  it("registers the tinyasr-resampler processor", () => {
    const harness = createWorkletHarness(48000);
    expect(harness.registeredName).toBe("tinyasr-resampler");
  });

  it.each([44100, 48000])(
    "resamples %i Hz mono audio to 16 kHz in exact 640-sample chunks",
    (sampleRate) => {
      const harness = createWorkletHarness(sampleRate);
      const processor = new harness.Processor();

      const { emitted, transfers } = feedConstantSignal(
        processor,
        sampleRate,
        1,
      );
      const totalSamples = emitted.reduce(
        (sum, chunk) => sum + chunk.length,
        0,
      );

      expect(emitted.length).toBeGreaterThanOrEqual(24);
      expect(emitted.every((chunk) => chunk.length === 640)).toBe(true);
      expect(transfers.every((transfer) => transfer.length === 1)).toBe(true);
      expect(totalSamples).toBe(emitted.length * 640);
      expect(totalSamples).toBeGreaterThan(15600);
      expect(totalSamples).toBeLessThan(16200);

      const steadyChunk = emitted[emitted.length - 1];
      expect(Math.abs(steadyChunk[0] - 0.5)).toBeLessThan(0.001);
      expect(Math.abs(steadyChunk[100] - 0.5)).toBeLessThan(0.001);
    },
  );

  it("does not emit a partial chunk before 640 samples are ready", () => {
    const harness = createWorkletHarness(48000);
    const processor = new harness.Processor();
    const emitted: Float32Array[] = [];
    processor.port.postMessage = (chunk: Float32Array) => {
      emitted.push(chunk);
    };

    // ~40 ms at 48 kHz would only emit ~21 ms at 16 kHz (< 640 samples).
    const block = new Float32Array(128).fill(0.25);
    for (let index = 0; index < 8; index += 1) {
      processor.process([[block]]);
    }
    expect(emitted).toHaveLength(0);

    for (let index = 0; index < 20; index += 1) {
      processor.process([[block]]);
    }
    expect(emitted.length).toBeGreaterThan(0);
    expect(emitted.every((chunk) => chunk.length === 640)).toBe(true);
  });
});
