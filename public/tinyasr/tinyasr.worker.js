// TinyASR single-threaded WASM worker.
// Interop follows the official TinyASR web demo (web/index.html) and the C API
// in include/tinyasr.h / include/tinylid.h.
const ERROR_BUFFER_SIZE = 512;
const BEAM_WIDTH = 1;
const decoder = new TextDecoder();

let wasm = null;
let runtimeVersion = 0;
let vadBytes = null;
let tinylidModel = null;
let model = null;
let session = null;

function errorMessage(error) {
  return error && error.message ? error.message : "TinyASR worker error.";
}

function requireWasm() {
  if (!wasm) throw new Error("TinyASR runtime is not initialized.");
  return wasm;
}

function memoryBytes(exports) {
  return new Uint8Array(exports.memory.buffer);
}

function readCString(exports, pointer) {
  if (!pointer) return "";
  const memory = memoryBytes(exports);
  let end = pointer;
  while (end < memory.length && memory[end] !== 0) end += 1;
  return decoder.decode(memory.subarray(pointer, end));
}

function allocateBytes(exports, bytes) {
  const pointer = exports.tinyasr_alloc(Math.max(1, bytes.byteLength));
  if (!pointer) throw new Error("TinyASR WASM memory allocation failed.");
  if (bytes.byteLength > 0) {
    new Uint8Array(exports.memory.buffer, pointer, bytes.byteLength).set(bytes);
  }
  return { pointer, length: bytes.byteLength };
}

function allocateCString(exports, value) {
  const encoded = new TextEncoder().encode(`${value}\0`);
  const allocation = allocateBytes(exports, encoded);
  memoryBytes(exports)[allocation.pointer + encoded.byteLength - 1] = 0;
  return allocation;
}

function parseEvents(exports, pointer) {
  if (!pointer) return [];
  const raw = readCString(exports, pointer);
  if (!raw) return [];
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("TinyASR returned an invalid event payload.");
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (event) =>
      event &&
      typeof event === "object" &&
      (event.type === "commit" ||
        event.type === "partial" ||
        event.type === "replace" ||
        event.type === "eou"),
  );
}

function withPcm(exports, pcm, action) {
  const byteLength = pcm.length * Float32Array.BYTES_PER_ELEMENT;
  const pointer = exports.tinyasr_alloc(Math.max(1, byteLength));
  if (!pointer) throw new Error("TinyASR WASM memory allocation failed.");
  try {
    new Float32Array(exports.memory.buffer, pointer, pcm.length).set(pcm);
    return action(pointer, pcm.length);
  } finally {
    exports.tinyasr_dealloc(pointer, Math.max(1, byteLength));
  }
}

function freeModel() {
  if (!wasm || !model) return;
  wasm.tinyasr_free(model.pointer);
  model = null;
}

function freeTinylid() {
  if (!wasm || !tinylidModel) return;
  wasm.tinylid_free(tinylidModel);
  tinylidModel = null;
}

function memoryAllocation(exports, bytes, allocator, deallocator) {
  const pointer = allocator(Math.max(1, bytes.byteLength));
  if (!pointer) throw new Error("TinyASR WASM memory allocation failed.");
  if (bytes.byteLength > 0) {
    new Uint8Array(exports.memory.buffer, pointer, bytes.byteLength).set(bytes);
  }
  return { pointer, length: bytes.byteLength, dealloc: deallocator };
}

function freeSession(finish) {
  if (!wasm || !session) return [];
  const current = session;
  session = null;
  try {
    return finish
      ? parseEvents(wasm, wasm.tinyasr_session_finish(current.pointer))
      : [];
  } finally {
    wasm.tinyasr_session_free(current.pointer);
  }
}

async function decompressGzip(input) {
  if (input.length < 2 || input[0] !== 0x1f || input[1] !== 0x8b) {
    return input;
  }
  const output = await new Response(
    new Blob([input])
      .stream()
      .pipeThrough(new DecompressionStream("gzip")),
  ).arrayBuffer();
  return new Uint8Array(output);
}

async function handleMessage(message) {
  switch (message.type) {
    case "init-runtime": {
      if (wasm) {
        self.postMessage({
          id: message.id,
          type: "runtime-ready",
          runtimeVersion,
        });
        return;
      }

      const wasmModule = new WebAssembly.Module(message.wasm);
      const instance = new WebAssembly.Instance(wasmModule, {
        env: { now: () => performance.now() / 1000 },
      });
      const exports = instance.exports;
      if (
        !exports.memory ||
        typeof exports.tinyasr_version !== "function"
      ) {
        throw new Error("Invalid TinyASR WASM runtime.");
      }
      wasm = exports;
      runtimeVersion = exports.tinyasr_version();
      self.postMessage({
        id: message.id,
        type: "runtime-ready",
        runtimeVersion,
      });
      return;
    }

    case "load-tinylid": {
      const exports = requireWasm();
      if (tinylidModel) {
        self.postMessage({ id: message.id, type: "tinylid-loaded" });
        return;
      }

      if (!vadBytes) {
        if (!message.vadGz) {
          throw new Error("Silero VAD model is required for TinyLID.");
        }
        vadBytes = await decompressGzip(new Uint8Array(message.vadGz));
      }
      const tinylidBytes = await decompressGzip(
        new Uint8Array(message.tinylidGz),
      );
      const modelPointer = exports.tinylid_alloc(
        Math.max(1, tinylidBytes.byteLength),
      );
      if (!modelPointer) {
        throw new Error("TinyASR WASM memory allocation failed.");
      }
      memoryBytes(exports).set(tinylidBytes, modelPointer);
      let loaded = 0;
      try {
        loaded = exports.tinylid_load(modelPointer, tinylidBytes.byteLength);
      } finally {
        exports.tinylid_dealloc(
          modelPointer,
          Math.max(1, tinylidBytes.byteLength),
        );
      }
      if (!loaded) {
        throw new Error("Could not load the TinyLID model.");
      }

      const vadAllocation = memoryAllocation(
        exports,
        vadBytes,
        exports.tinylid_alloc,
        exports.tinylid_dealloc,
      );
      try {
        const rc = exports.tinylid_set_vad(
          loaded,
          vadAllocation.pointer,
          vadAllocation.length,
        );
        if (rc !== 0) {
          throw new Error("Could not initialize TinyLID voice activity detection.");
        }
      } catch (error) {
        exports.tinylid_free(loaded);
        throw error;
      } finally {
        exports.tinylid_dealloc(
          vadAllocation.pointer,
          Math.max(1, vadAllocation.length),
        );
      }

      tinylidModel = loaded;
      self.postMessage({ id: message.id, type: "tinylid-loaded" });
      return;
    }

    case "detect-language": {
      const exports = requireWasm();
      if (!tinylidModel) throw new Error("TinyLID is not initialized.");
      const pcm = new Float32Array(message.pcm);
      if (pcm.length === 0) {
        self.postMessage({
          id: message.id,
          type: "language-detected",
          detected: false,
          language: null,
          probability: 0,
        });
        return;
      }

      const audioAllocation = memoryAllocation(
        exports,
        new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength),
        exports.tinylid_alloc,
        exports.tinylid_dealloc,
      );
      const languagePointer = exports.tinylid_alloc(32);
      const probabilityPointer = exports.tinylid_alloc(4);
      const candidatesBytes = new TextEncoder().encode(
        "en,hi\0",
      );
      const candidatesAllocation = memoryAllocation(
        exports,
        candidatesBytes,
        exports.tinylid_alloc,
        exports.tinylid_dealloc,
      );
      if (!languagePointer || !probabilityPointer) {
        exports.tinylid_dealloc(
          audioAllocation.pointer,
          Math.max(1, audioAllocation.length),
        );
        exports.tinylid_dealloc(
          candidatesAllocation.pointer,
          Math.max(1, candidatesAllocation.length),
        );
        if (languagePointer) exports.tinylid_dealloc(languagePointer, 32);
        if (probabilityPointer) exports.tinylid_dealloc(probabilityPointer, 4);
        throw new Error("TinyASR WASM memory allocation failed.");
      }
      memoryBytes(exports)[languagePointer] = 0;

      let resultCode = -1;
      let language = null;
      let probability = 0;
      try {
        resultCode = exports.tinylid_detect(
          tinylidModel,
          audioAllocation.pointer,
          pcm.length,
          candidatesAllocation.pointer,
          languagePointer,
          32,
          probabilityPointer,
        );
        if (resultCode === 1) {
          const detected = readCString(exports, languagePointer).toLowerCase();
          probability = new Float32Array(
            exports.memory.buffer,
            probabilityPointer,
            1,
          )[0];
          if (detected === "en" || detected === "hi") {
            language = detected;
          } else {
            language = null;
          }
        } else if (resultCode === 0) {
          language = null;
        } else {
          throw new Error("TinyLID language detection failed.");
        }
      } finally {
        exports.tinylid_dealloc(
          audioAllocation.pointer,
          Math.max(1, audioAllocation.length),
        );
        exports.tinylid_dealloc(languagePointer, 32);
        exports.tinylid_dealloc(probabilityPointer, 4);
        exports.tinylid_dealloc(
          candidatesAllocation.pointer,
          Math.max(1, candidatesAllocation.length),
        );
      }

      self.postMessage({
        id: message.id,
        type: "language-detected",
        detected: resultCode === 1 && language !== null,
        language,
        probability:
          Number.isFinite(probability) && probability >= 0 ? probability : 0,
      });
      return;
    }

    case "load-model": {
      const exports = requireWasm();
      if (
        model &&
        model.language === message.language &&
        model.fileName === message.fileName
      ) {
        self.postMessage({
          id: message.id,
          type: "model-loaded",
          language: message.language,
          fileName: message.fileName,
        });
        return;
      }

      freeSession(false);
      if (!vadBytes) {
        if (!message.vadGz) {
          throw new Error("Silero VAD model is required.");
        }
        vadBytes = await decompressGzip(new Uint8Array(message.vadGz));
      }
      if (model) freeModel();
      const nextVad = vadBytes;
      const nextModelBytes = await decompressGzip(
        new Uint8Array(message.modelGz),
      );

      const modelAllocation = allocateBytes(exports, nextModelBytes);
      const vadAllocation = allocateBytes(exports, nextVad);
      const errorPointer = exports.tinyasr_alloc(ERROR_BUFFER_SIZE);
      if (!errorPointer) {
        exports.tinyasr_dealloc(
          modelAllocation.pointer,
          Math.max(1, modelAllocation.length),
        );
        exports.tinyasr_dealloc(
          vadAllocation.pointer,
          Math.max(1, vadAllocation.length),
        );
        throw new Error("TinyASR WASM memory allocation failed.");
      }
      memoryBytes(exports)[errorPointer] = 0;

      let pointer = 0;
      try {
        pointer = exports.tinyasr_load(
          modelAllocation.pointer,
          modelAllocation.length,
          vadAllocation.pointer,
          vadAllocation.length,
          errorPointer,
          ERROR_BUFFER_SIZE,
        );
        if (!pointer) {
          throw new Error(
            readCString(exports, errorPointer) ||
              "Could not load the TinyASR model.",
          );
        }
      } finally {
        exports.tinyasr_dealloc(
          modelAllocation.pointer,
          Math.max(1, modelAllocation.length),
        );
        exports.tinyasr_dealloc(
          vadAllocation.pointer,
          Math.max(1, vadAllocation.length),
        );
        exports.tinyasr_dealloc(errorPointer, ERROR_BUFFER_SIZE);
      }

      model = {
        pointer,
        language: message.language,
        fileName: message.fileName,
      };
      self.postMessage({
        id: message.id,
        type: "model-loaded",
        language: message.language,
        fileName: message.fileName,
      });
      return;
    }

    case "start-session": {
      const exports = requireWasm();
      if (!model) throw new Error("No TinyASR speech model is loaded.");
      if (model.language !== message.language) {
        throw new Error(
          "The loaded TinyASR model does not match the language.",
        );
      }
      freeSession(false);

      const languageAllocation = allocateCString(exports, message.language);
      const errorPointer = exports.tinyasr_alloc(ERROR_BUFFER_SIZE);
      if (!errorPointer) {
        exports.tinyasr_dealloc(
          languageAllocation.pointer,
          Math.max(1, languageAllocation.length),
        );
        throw new Error("TinyASR WASM memory allocation failed.");
      }
      memoryBytes(exports)[errorPointer] = 0;

      let pointer = 0;
      try {
        pointer = exports.tinyasr_session_new(
          model.pointer,
          languageAllocation.pointer,
          exports.tinyasr_clock(),
          BEAM_WIDTH,
          0,
          errorPointer,
          ERROR_BUFFER_SIZE,
        );
        if (!pointer) {
          throw new Error(
            readCString(exports, errorPointer) ||
              "Could not start TinyASR recognition.",
          );
        }
      } finally {
        exports.tinyasr_dealloc(
          languageAllocation.pointer,
          Math.max(1, languageAllocation.length),
        );
        exports.tinyasr_dealloc(errorPointer, ERROR_BUFFER_SIZE);
      }

      session = { pointer, language: message.language };
      self.postMessage({
        id: message.id,
        type: "session-started",
        language: message.language,
      });
      return;
    }

    case "audio": {
      const exports = requireWasm();
      if (!session) return;
      const sessionPointer = session.pointer;
      const pcm = new Float32Array(message.pcm);
      if (pcm.length === 0) return;
      const events = withPcm(exports, pcm, (pointer, length) =>
        parseEvents(
          exports,
          exports.tinyasr_session_push(sessionPointer, pointer, length),
        ),
      );
      if (events.length > 0) {
        self.postMessage({ id: message.id, type: "events", events });
      }
      return;
    }

    case "stop-session": {
      const events = freeSession(true);
      self.postMessage({
        id: message.id,
        type: "session-finished",
        events,
      });
      return;
    }

    case "cancel-session": {
      freeSession(false);
      self.postMessage({ id: message.id, type: "session-cancelled" });
      return;
    }

    case "dispose": {
      freeSession(false);
      freeTinylid();
      freeModel();
      vadBytes = null;
      self.postMessage({ id: message.id, type: "disposed" });
      return;
    }
  }
}

let queue = Promise.resolve();
self.onmessage = (event) => {
  const message = event.data;
  queue = queue
    .then(() => handleMessage(message))
    .catch((error) => {
      self.postMessage({
        id: message.id,
        type: "error",
        message: errorMessage(error),
      });
    });
};
