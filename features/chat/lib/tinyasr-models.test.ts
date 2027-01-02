import { afterEach, describe, expect, it, vi } from "vitest";

import {
  TINYASR_HF_REVISION,
  TINYASR_HF_BASE_URL,
  TINYASR_MODEL_VERSION_HEADER,
  TINYASR_WASM_URLS,
  TinyAsrModelError,
  fetchTinyAsrAsset,
  loadTinyAsrWasm,
  parseTinyAsrManifest,
  resolveLanguageModel,
  resolvePinnedModel,
  resolveSileroVad,
  resolveTinyLid,
  type TinyAsrManifestEntry,
} from "./tinyasr-models";

const MANIFEST: TinyAsrManifestEntry[] = [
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
    languages: ["en", "other"],
    model:
      "https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/en-other.tzf.gz",
    version: 10,
  },
  {
    languages: ["hi", "hi-Deva", "mr"],
    model:
      "https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/hi-mr-ur.tzf.gz",
    version: 10,
  },
];

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("TinyASR language-to-model resolution", () => {
  it("pins English and Hindi to their separate model packs and immutable HF revision", () => {
    const english = resolveLanguageModel(MANIFEST, "en", 10);
    expect(english.fileName).toBe("en-ru-uk.tzf.gz");
    expect(english.version).toBe(10);
    expect(english.url).toBe(
      `${TINYASR_HF_BASE_URL}/models/en-ru-uk.tzf.gz`,
    );
    expect(english.url).toContain(TINYASR_HF_REVISION);
    expect(english.url).not.toContain("/resolve/main/");

    const hindi = resolveLanguageModel(MANIFEST, "hi", 10);
    expect(hindi.fileName).toBe("hi-mr-ur.tzf.gz");
    expect(hindi.version).toBe(10);
    expect(hindi.url).toBe(
      `${TINYASR_HF_BASE_URL}/models/hi-mr-ur.tzf.gz`,
    );
    expect(hindi.url).not.toContain("/resolve/main/");

    const vad = resolveSileroVad(MANIFEST, 10);
    expect(vad.fileName).toBe("silero_vad.onnx.gz");
    expect(vad.url).toBe(
      `${TINYASR_HF_BASE_URL}/models/silero_vad.onnx.gz`,
    );

    const tinylid = resolveTinyLid(MANIFEST, 10);
    expect(tinylid.fileName).toBe("tinylid.bin.gz");
    expect(tinylid.version).toBe(10);
    expect(tinylid.url).toBe(
      `${TINYASR_HF_BASE_URL}/models/tinylid.bin.gz`,
    );
    expect(tinylid.url).not.toContain("/resolve/main/");
  });

  it("applies the per-code version rule and keeps first entry on equal versions", () => {
    const manifest: TinyAsrManifestEntry[] = [
      {
        languages: ["en"],
        model: "https://example.test/models/en-v9.tzf.gz",
        version: 9,
      },
      {
        languages: ["en"],
        model: "https://example.test/models/en-v10.tzf.gz",
        version: 10,
      },
      {
        languages: ["en"],
        model: "https://example.test/models/en-v11.tzf.gz",
        version: 11,
      },
      {
        languages: ["fr"],
        model: "https://example.test/models/fr-first.tzf.gz",
        version: 8,
      },
      {
        languages: ["fr"],
        model: "https://example.test/models/fr-second.tzf.gz",
        version: 8,
      },
    ];

    expect(resolvePinnedModel(manifest, "en", 10).fileName).toBe(
      "en-v10.tzf.gz",
    );
    expect(resolvePinnedModel(manifest, "en", 9).fileName).toBe(
      "en-v9.tzf.gz",
    );
    expect(resolvePinnedModel(manifest, "fr", 10).fileName).toBe(
      "fr-first.tzf.gz",
    );
    expect(() => resolvePinnedModel(manifest, "en", 8)).toThrow(
      TinyAsrModelError,
    );
    expect(() => resolveLanguageModel(manifest, "hi", 10)).toThrow(
      TinyAsrModelError,
    );
  });

  it("normalizes manifest codes and validates malformed manifest entries", () => {
    const parsed = parseTinyAsrManifest([
      {
        languages: ["HI_deva"],
        model: "https://example.test/models/hi-test.tzf.gz",
        version: 10,
      },
      { languages: ["bad"], model: "missing", version: 0 },
      { not: "an entry" },
    ]);
    expect(parsed).toHaveLength(1);
    const resolved = resolvePinnedModel(parsed, "hi-deva", 10);
    expect(resolved.fileName).toBe("hi-test.tzf.gz");
  });
});

describe("TinyASR WASM runtime asset loading", () => {
  it("uses relaxed SIMD when WebAssembly.validate accepts it", async () => {
    const relaxed = new TextEncoder().encode("relaxed").buffer;
    const standard = new TextEncoder().encode("standard").buffer;
    const fetcher = vi.fn(async (input: RequestInfo | URL) =>
      input === TINYASR_WASM_URLS.relaxed
        ? new Response(relaxed)
        : new Response(standard),
    );

    const bytes = await loadTinyAsrWasm({
      fetcher: fetcher as unknown as typeof fetch,
      validate: () => true,
    });

    expect(new TextDecoder().decode(bytes)).toBe("relaxed");
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith(
      TINYASR_WASM_URLS.relaxed,
      expect.objectContaining({ cache: "force-cache" }),
    );
  });

  it("falls back to the standard SIMD build when relaxed validation fails", async () => {
    const relaxed = new TextEncoder().encode("relaxed").buffer;
    const standard = new TextEncoder().encode("standard").buffer;
    const fetcher = vi.fn(async (input: RequestInfo | URL) =>
      input === TINYASR_WASM_URLS.relaxed
        ? new Response(relaxed)
        : new Response(standard),
    );

    const bytes = await loadTinyAsrWasm({
      fetcher: fetcher as unknown as typeof fetch,
      validate: (input) =>
        new TextDecoder().decode(input as ArrayBuffer) === "standard",
    });

    expect(new TextDecoder().decode(bytes)).toBe("standard");
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher).toHaveBeenLastCalledWith(
      TINYASR_WASM_URLS.standard,
      expect.objectContaining({ cache: "force-cache" }),
    );
  });

  it("rejects when neither WASM build is supported", async () => {
    const fetcher = vi.fn(async () => new Response(new Uint8Array([0, 0])));
    await expect(
      loadTinyAsrWasm({
        fetcher: fetcher as unknown as typeof fetch,
        validate: () => false,
      }),
    ).rejects.toThrow(/does not support/);
  });
});

describe("TinyASR model download caching", () => {
  function stubCacheStorage() {
    const stored = new Map<string, Response>();
    const cache = {
      match: vi.fn(async (url: string) => stored.get(url)),
      put: vi.fn(async (url: string, response: Response) => {
        stored.set(url, response);
      }),
      delete: vi.fn(async (url: string) => stored.delete(url)),
    };
    vi.stubGlobal("caches", {
      open: vi.fn(async () => cache),
    });
    return { cache, stored };
  }

  it("verifies version, reports progress and reuses cached model bytes", async () => {
    const { cache, stored } = stubCacheStorage();
    const modelUrl = `${TINYASR_HF_BASE_URL}/models/en-ru-uk.tzf.gz`;
    const payload = new Uint8Array([1, 2, 3, 4]);
    const fetcher = vi.fn(async () =>
      new Response(payload, {
        headers: { "content-length": String(payload.byteLength) },
      }),
    );
    const progress = vi.fn();

    const first = await fetchTinyAsrAsset(modelUrl, 10, 10, {
      fetcher: fetcher as unknown as typeof fetch,
      onProgress: progress,
    });
    expect(new Uint8Array(first)).toEqual(payload);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(progress).toHaveBeenCalledWith(
      expect.objectContaining({ loaded: 4, total: 4 }),
    );
    expect(cache.put).toHaveBeenCalledWith(
      modelUrl,
      expect.any(Response),
    );
    const cachedResponse = stored.get(modelUrl);
    expect(cachedResponse?.headers.get(TINYASR_MODEL_VERSION_HEADER)).toBe(
      "10",
    );

    const second = await fetchTinyAsrAsset(modelUrl, 10, 10, {
      fetcher: fetcher as unknown as typeof fetch,
    });
    expect(new Uint8Array(second)).toEqual(payload);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("rejects models newer than the loaded runtime before fetching", async () => {
    const fetcher = vi.fn();
    await expect(
      fetchTinyAsrAsset(
        `${TINYASR_HF_BASE_URL}/models/en-ru-uk.tzf.gz`,
        11,
        10,
        { fetcher: fetcher as unknown as typeof fetch },
      ),
    ).rejects.toMatchObject({ code: "NO_COMPATIBLE_MODEL" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("reports HTTP download failures as model errors", async () => {
    const fetcher = vi.fn(async () => new Response("missing", { status: 404 }));
    await expect(
      fetchTinyAsrAsset(
        `${TINYASR_HF_BASE_URL}/models/en-ru-uk.tzf.gz`,
        10,
        10,
        { fetcher: fetcher as unknown as typeof fetch },
      ),
    ).rejects.toMatchObject({ code: "DOWNLOAD_FAILED" });
  });

  it("caches tinylid and Silero VAD helper assets through the same pinned cache", async () => {
    const { cache } = stubCacheStorage();
    const fetcher = vi.fn(
      async () => new Response(new Uint8Array([5, 6, 7, 8])),
    );
    const tinylid = resolveTinyLid(MANIFEST, 10);
    const vad = resolveSileroVad(MANIFEST, 10);

    await fetchTinyAsrAsset(tinylid.url, tinylid.version, 10, {
      fetcher: fetcher as unknown as typeof fetch,
    });
    await fetchTinyAsrAsset(tinylid.url, tinylid.version, 10, {
      fetcher: fetcher as unknown as typeof fetch,
    });
    await fetchTinyAsrAsset(vad.url, vad.version, 10, {
      fetcher: fetcher as unknown as typeof fetch,
    });

    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(cache.put).toHaveBeenCalledTimes(2);
    expect(cache.match).toHaveBeenCalledWith(tinylid.url);
    expect(cache.match).toHaveBeenCalledWith(vad.url);
  });
});
