import type {
  TinyAsrDownloadProgress,
} from "./tinyasr-protocol";
import {
  TINYASR_SAMPLE_RATE,
  TINYASR_CHUNK_SAMPLES,
  TINYASR_CHUNK_MS,
  type VoiceLanguage,
} from "./tinyasr-protocol";

// Pinned source revision used to vendor the WASM assets and the immutable HF
// model revision used for manifest and asset downloads.
export const TINYASR_SOURCE_REVISION =
  "82df8aaa266baacd80f54f80459028dd24e55b31";
export const TINYASR_HF_REVISION =
  "688bb321efd4609a4ff1378647faba0a6ce4e48e";
export const TINYASR_HF_BASE_URL = `https://huggingface.co/TelegramMessenger/TinyASR/resolve/${TINYASR_HF_REVISION}`;
export const TINYASR_MANIFEST_URL = `${TINYASR_HF_BASE_URL}/models.json`;
export const TINYASR_CACHE_NAME = "agentos-tinyasr-v1";
export const TINYASR_MODEL_VERSION_HEADER = "x-tinyasr-model-version";
export const TINYASR_VAD_CODE = "silero-vad";
export const TINYASR_TINYLID_CODE = "tinylid";

export const TINYASR_WASM_URLS = {
  relaxed: "/tinyasr/tinyasr-relaxed.wasm",
  standard: "/tinyasr/tinyasr.wasm",
} as const;
export const TINYASR_WORKLET_URL = "/tinyasr/audio-worklet.js";
export const TINYASR_WORKER_URL = "/tinyasr/tinyasr.worker.js";

export const VOICE_LANGUAGES: readonly VoiceLanguage[] = ["en", "hi"];

export interface TinyAsrManifestEntry {
  languages: string[];
  model: string;
  version: number;
}

export interface ResolvedTinyAsrModel {
  code: string;
  fileName: string;
  url: string;
  version: number;
}

export type TinyAsrModelErrorCode =
  | "INVALID_MANIFEST"
  | "UNKNOWN_LANGUAGE"
  | "NO_COMPATIBLE_MODEL"
  | "INVALID_MODEL_URL"
  | "DOWNLOAD_FAILED";

export class TinyAsrModelError extends Error {
  readonly code: TinyAsrModelErrorCode;

  constructor(code: TinyAsrModelErrorCode, message: string) {
    super(message);
    this.name = "TinyAsrModelError";
    this.code = code;
  }
}

export function normalizeLanguageCode(code: string): string {
  return code.trim().toLowerCase().replace(/_/g, "-");
}

export function parseTinyAsrManifest(value: unknown): TinyAsrManifestEntry[] {
  if (!Array.isArray(value)) {
    throw new TinyAsrModelError(
      "INVALID_MANIFEST",
      "TinyASR model manifest is not a list.",
    );
  }

  const entries: TinyAsrManifestEntry[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) continue;
    const languages = "languages" in item ? item.languages : null;
    const model = "model" in item ? item.model : null;
    const version = "version" in item ? item.version : null;
    if (
      !Array.isArray(languages) ||
      !languages.every((language) => typeof language === "string") ||
      typeof model !== "string" ||
      typeof version !== "number" ||
      !Number.isInteger(version) ||
      version <= 0
    ) {
      continue;
    }
    entries.push({ languages, model, version });
  }

  return entries;
}

/**
 * Exact INTEGRATION.md resolution rule: per code, ignore entries newer than
 * the loaded library; keep the highest compatible version; on equal versions
 * the first entry in manifest order wins.
 */
export function resolveManifestEntries(
  manifest: readonly TinyAsrManifestEntry[],
  runtimeVersion: number,
): Map<string, TinyAsrManifestEntry> {
  const best = new Map<string, TinyAsrManifestEntry>();

  for (const entry of manifest) {
    if (entry.version > runtimeVersion) continue;
    for (const rawCode of entry.languages) {
      const code = normalizeLanguageCode(rawCode);
      const current = best.get(code);
      if (!current || entry.version > current.version) {
        best.set(code, entry);
      }
    }
  }

  return best;
}

export function assertModelVersionCompatible(
  entry: TinyAsrManifestEntry,
  runtimeVersion: number,
): void {
  if (
    !Number.isFinite(runtimeVersion) ||
    runtimeVersion <= 0 ||
    entry.version > runtimeVersion
  ) {
    throw new TinyAsrModelError(
      "NO_COMPATIBLE_MODEL",
      `Model version ${entry.version} requires TinyASR runtime ${entry.version} or newer.`,
    );
  }
}

export function extractModelFileName(modelUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(modelUrl);
  } catch {
    throw new TinyAsrModelError(
      "INVALID_MODEL_URL",
      "TinyASR model URL is invalid.",
    );
  }

  const fileName = parsed.pathname.split("/").pop() ?? "";
  if (
    !fileName ||
    !/^[A-Za-z0-9._-]+$/.test(fileName) ||
    !fileName.endsWith(".gz")
  ) {
    throw new TinyAsrModelError(
      "INVALID_MODEL_URL",
      "TinyASR model URL does not point to a valid gzipped model file.",
    );
  }
  return fileName;
}

export function resolvePinnedModel(
  manifest: readonly TinyAsrManifestEntry[],
  code: string,
  runtimeVersion: number,
): ResolvedTinyAsrModel {
  const normalizedCode = normalizeLanguageCode(code);
  const resolved = resolveManifestEntries(manifest, runtimeVersion).get(
    normalizedCode,
  );

  if (!resolved) {
    throw new TinyAsrModelError(
      "NO_COMPATIBLE_MODEL",
      `No compatible TinyASR model is available for "${code}" on runtime version ${runtimeVersion}.`,
    );
  }

  assertModelVersionCompatible(resolved, runtimeVersion);
  const fileName = extractModelFileName(resolved.model);

  return {
    code: normalizedCode,
    fileName,
    url: `${TINYASR_HF_BASE_URL}/models/${encodeURIComponent(fileName)}`,
    version: resolved.version,
  };
}

export function resolveLanguageModel(
  manifest: readonly TinyAsrManifestEntry[],
  language: VoiceLanguage,
  runtimeVersion: number,
): ResolvedTinyAsrModel {
  if (!VOICE_LANGUAGES.includes(language)) {
    throw new TinyAsrModelError(
      "UNKNOWN_LANGUAGE",
      `Unsupported dictation language "${language}".`,
    );
  }
  return resolvePinnedModel(manifest, language, runtimeVersion);
}

export function resolveSileroVad(
  manifest: readonly TinyAsrManifestEntry[],
  runtimeVersion: number,
): ResolvedTinyAsrModel {
  return resolvePinnedModel(manifest, TINYASR_VAD_CODE, runtimeVersion);
}

export function resolveTinyLid(
  manifest: readonly TinyAsrManifestEntry[],
  runtimeVersion: number,
): ResolvedTinyAsrModel {
  return resolvePinnedModel(manifest, TINYASR_TINYLID_CODE, runtimeVersion);
}

export interface FetchAssetOptions {
  fetcher?: typeof fetch;
  signal?: AbortSignal;
  onProgress?: (progress: TinyAsrDownloadProgress) => void;
}

async function openModelCache(): Promise<Cache | null> {
  if (typeof caches === "undefined") return null;
  try {
    return await caches.open(TINYASR_CACHE_NAME);
  } catch {
    return null;
  }
}

async function readCachedAsset(
  cache: Cache,
  url: string,
  runtimeVersion: number,
): Promise<ArrayBuffer | null> {
  try {
    const response = await cache.match(url);
    if (!response?.ok) return null;
    const versionHeader = response.headers.get(TINYASR_MODEL_VERSION_HEADER);
    const cachedVersion = versionHeader === null ? null : Number(versionHeader);
    if (
      cachedVersion !== null &&
      (!Number.isFinite(cachedVersion) || cachedVersion > runtimeVersion)
    ) {
      await cache.delete(url);
      return null;
    }
    return await response.arrayBuffer();
  } catch {
    return null;
  }
}

async function writeCachedAsset(
  cache: Cache,
  url: string,
  bytes: ArrayBuffer,
  version: number,
): Promise<void> {
  try {
    await cache.put(
      url,
      new Response(bytes.slice(0), {
        headers: {
          "Content-Type": "application/gzip",
          [TINYASR_MODEL_VERSION_HEADER]: String(version),
        },
      }),
    );
  } catch {
    // Quota or private-mode failures should not break dictation.
  }
}

async function fetchAssetBytes(
  url: string,
  options: FetchAssetOptions = {},
): Promise<ArrayBuffer> {
  const fetcher = options.fetcher ?? fetch;
  let response: Response;
  try {
    response = await fetcher(url, {
      signal: options.signal,
      cache: "no-store",
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
    throw new TinyAsrModelError(
      "DOWNLOAD_FAILED",
      "Could not download the TinyASR model.",
    );
  }

  if (!response.ok) {
    throw new TinyAsrModelError(
      "DOWNLOAD_FAILED",
      `Could not download the TinyASR model (HTTP ${response.status}).`,
    );
  }

  const contentLength = response.headers.get("content-length");
  const parsedTotal =
    contentLength && /^\d+$/.test(contentLength)
      ? Number(contentLength)
      : null;

  if (!response.body) {
    const buffer = await response.arrayBuffer();
    options.onProgress?.({
      loaded: buffer.byteLength,
      total: parsedTotal ?? buffer.byteLength,
    });
    return buffer;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loaded += value.byteLength;
        options.onProgress?.({
          loaded,
          total: parsedTotal,
        });
      }
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined.buffer;
}

export async function fetchTinyAsrAsset(
  url: string,
  version: number,
  runtimeVersion: number,
  options: FetchAssetOptions = {},
): Promise<ArrayBuffer> {
  if (version > runtimeVersion) {
    throw new TinyAsrModelError(
      "NO_COMPATIBLE_MODEL",
      `Model version ${version} is newer than runtime version ${runtimeVersion}.`,
    );
  }

  const cache = await openModelCache();
  if (cache) {
    const cached = await readCachedAsset(cache, url, runtimeVersion);
    if (cached) {
      options.onProgress?.({
        loaded: cached.byteLength,
        total: cached.byteLength,
      });
      return cached;
    }
  }

  const bytes = await fetchAssetBytes(url, options);
  if (cache) {
    await writeCachedAsset(cache, url, bytes, version);
  }
  return bytes;
}

export interface LoadTinyAsrWasmOptions {
  fetcher?: typeof fetch;
  signal?: AbortSignal;
  validate?: (bytes: BufferSource) => boolean;
}

export async function loadTinyAsrWasm(
  options: LoadTinyAsrWasmOptions = {},
): Promise<ArrayBuffer> {
  const fetcher = options.fetcher ?? fetch;
  const validate =
    options.validate ??
    ((bytes: BufferSource) => WebAssembly.validate(bytes));

  async function fetchWasm(url: string): Promise<ArrayBuffer> {
    const response = await fetcher(url, {
      signal: options.signal,
      cache: "force-cache",
    });
    if (!response.ok) {
      throw new Error(`Could not load TinyASR WebAssembly (HTTP ${response.status}).`);
    }
    return response.arrayBuffer();
  }

  try {
    const relaxed = await fetchWasm(TINYASR_WASM_URLS.relaxed);
    if (validate(relaxed)) return relaxed;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
  }

  const standard = await fetchWasm(TINYASR_WASM_URLS.standard);
  if (!validate(standard)) {
    throw new Error(
      "This browser does not support the TinyASR WebAssembly runtime.",
    );
  }
  return standard;
}

export async function fetchTinyAsrManifest(
  options: Pick<FetchAssetOptions, "fetcher" | "signal"> = {},
): Promise<TinyAsrManifestEntry[]> {
  const bytes = await fetchTinyAsrAsset(
    TINYASR_MANIFEST_URL,
    Number.MAX_SAFE_INTEGER,
    Number.MAX_SAFE_INTEGER,
    {
      fetcher: options.fetcher,
      signal: options.signal,
    },
  );
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new TinyAsrModelError(
      "INVALID_MANIFEST",
      "TinyASR model manifest is not valid JSON.",
    );
  }
  return parseTinyAsrManifest(parsed);
}

export const TINYASR_AUDIO_CONFIG = {
  sampleRate: TINYASR_SAMPLE_RATE,
  chunkSamples: TINYASR_CHUNK_SAMPLES,
  chunkMs: TINYASR_CHUNK_MS,
} as const;
