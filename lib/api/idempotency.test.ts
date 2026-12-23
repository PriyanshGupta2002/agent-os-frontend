import { afterEach, describe, expect, it, vi } from "vitest";

import {
  clearAllPendingIdempotencyKeys,
  clearPendingIdempotencyKey,
  createIdempotencyKey,
  idempotencyKeyFor,
  stableRequestId,
} from "./idempotency";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createIdempotencyKey", () => {
  it("returns an explicitly provided key trimmed", () => {
    expect(createIdempotencyKey("  my-key  ")).toBe("my-key");
  });

  it("generates a key for blank input", () => {
    const first = createIdempotencyKey("   ");
    const second = createIdempotencyKey();
    expect(first.length).toBeGreaterThan(0);
    expect(second.length).toBeGreaterThan(0);
    expect(first).not.toBe(second);
  });

  it("caps keys at the backend maximum of 255 characters", () => {
    expect(createIdempotencyKey("x".repeat(300))).toHaveLength(255);
  });

  it("falls back to crypto.getRandomValues without randomUUID", () => {
    let counter = 0;
    vi.stubGlobal("crypto", {
      getRandomValues: (bytes: Uint8Array) => {
        counter += 1;
        bytes.fill(counter);
        return bytes;
      },
    });

    const first = createIdempotencyKey();
    const second = createIdempotencyKey();

    expect(first).toMatch(/^[0-9a-f]{32}$/);
    expect(first).toBe("01".repeat(16));
    expect(second).toBe("02".repeat(16));
    expect(second).not.toBe(first);
  });
});

describe("idempotencyKeyFor", () => {
  it("reuses the same key for retries of the same operation", () => {
    const slot = "test.retry";
    clearPendingIdempotencyKey(slot);
    const first = idempotencyKeyFor(slot, "payload-a");
    const retry = idempotencyKeyFor(slot, "payload-a");
    expect(retry).toBe(first);
  });

  it("mints a new key when the payload changes", () => {
    const slot = "test.changed-payload";
    clearPendingIdempotencyKey(slot);
    const first = idempotencyKeyFor(slot, "payload-a");
    const changed = idempotencyKeyFor(slot, "payload-b");
    expect(changed).not.toBe(first);
  });

  it("does not reuse keys across different operations", () => {
    clearPendingIdempotencyKey("test.op-a");
    clearPendingIdempotencyKey("test.op-b");
    const a = idempotencyKeyFor("test.op-a", "same");
    const b = idempotencyKeyFor("test.op-b", "same");
    expect(b).not.toBe(a);
  });

  it("mints a new key after the pending operation succeeds", () => {
    const slot = "test.success";
    const first = idempotencyKeyFor(slot, "payload");
    clearPendingIdempotencyKey(slot);
    expect(idempotencyKeyFor(slot, "payload")).not.toBe(first);
  });

  it("clears every pending key when all are cleared", () => {
    const firstSlot = "test.clear-all-a";
    const secondSlot = "test.clear-all-b";
    const first = idempotencyKeyFor(firstSlot, "payload");
    const second = idempotencyKeyFor(secondSlot, "payload");

    clearAllPendingIdempotencyKeys();

    expect(idempotencyKeyFor(firstSlot, "payload")).not.toBe(first);
    expect(idempotencyKeyFor(secondSlot, "payload")).not.toBe(second);
  });

  it("prefers an explicitly provided key", () => {
    expect(idempotencyKeyFor("test.explicit", "payload", " given ")).toBe(
      "given",
    );
  });
});

describe("stableRequestId", () => {
  it("is stable for the same key and differs for another key", () => {
    expect(stableRequestId("key-a")).toBe(stableRequestId("key-a"));
    expect(stableRequestId("key-a")).not.toBe(stableRequestId("key-b"));
  });
});
