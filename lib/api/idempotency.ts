// Backend contract (verified in backend/src/modules/idempotency):
// key is bound to user + endpoint scope + canonical payload, max 255 chars,
// completed responses replay for 24h; same key + different payload -> 409.
// So a key may only be reused for the exact same logical operation/payload.
const MAX_KEY_CHARS = 255;

export function createIdempotencyKey(key?: string): string {
  const provided = key?.trim();
  if (provided) {
    return provided.slice(0, MAX_KEY_CHARS);
  }

  const webCrypto =
    typeof crypto !== "undefined"
      ? (crypto as {
          randomUUID?: () => string;
          getRandomValues?: (array: Uint8Array) => void;
        })
      : undefined;
  if (webCrypto?.randomUUID) {
    return webCrypto.randomUUID();
  }

  if (webCrypto?.getRandomValues) {
    const bytes = new Uint8Array(16);
    webCrypto.getRandomValues(bytes);
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
      "",
    );
  }

  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

const pendingKeys = new Map<string, { fingerprint: string; key: string }>();

// One key per logical operation: reuse while the same operation (slot +
// fingerprint) has not succeeded, mint a new key when the payload changes.
export function idempotencyKeyFor(
  slot: string,
  fingerprint: string,
  providedKey?: string,
): string {
  const explicit = providedKey?.trim();
  if (explicit) {
    return explicit.slice(0, MAX_KEY_CHARS);
  }

  const pending = pendingKeys.get(slot);
  if (pending && pending.fingerprint === fingerprint) {
    return pending.key;
  }

  const key = createIdempotencyKey();
  pendingKeys.set(slot, { fingerprint, key });
  return key;
}

export function clearPendingIdempotencyKey(slot: string): void {
  pendingKeys.delete(slot);
}

export function clearAllPendingIdempotencyKeys(): void {
  pendingKeys.clear();
}

export function stableRequestId(key: string): number {
  let hash = 2166136261;
  for (let index = 0; index < key.length; index += 1) {
    hash ^= key.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
