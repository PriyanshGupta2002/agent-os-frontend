import { afterEach, describe, expect, it, vi } from "vitest";

import {
  TINYASR_LAST_DETECTED_LANGUAGE_KEY,
  TINYASR_MANUAL_LANGUAGE_KEY,
  rememberDetectedLanguage,
  rememberManualLanguage,
  resolveFallbackLanguage,
} from "./tinyasr-language";

function storageWith(values: Record<string, string>) {
  return {
    getItem: (key: string) => values[key] ?? null,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("TinyASR language fallback priority", () => {
  it("prefers last detected language over manual, browser and default", () => {
    expect(
      resolveFallbackLanguage({
        storage: storageWith({
          [TINYASR_LAST_DETECTED_LANGUAGE_KEY]: "hi",
          [TINYASR_MANUAL_LANGUAGE_KEY]: "en",
        }),
        browserLanguage: "en-US",
      }),
    ).toBe("hi");
  });

  it("falls back to manual language when no detected language exists", () => {
    expect(
      resolveFallbackLanguage({
        storage: storageWith({ [TINYASR_MANUAL_LANGUAGE_KEY]: "hi" }),
        browserLanguage: "en-US",
      }),
    ).toBe("hi");
  });

  it("falls back to supported browser language and then English", () => {
    expect(
      resolveFallbackLanguage({
        storage: storageWith({}),
        browserLanguage: "hi-IN",
      }),
    ).toBe("hi");
    expect(
      resolveFallbackLanguage({
        storage: storageWith({}),
        browserLanguage: "en-GB",
      }),
    ).toBe("en");
    expect(
      resolveFallbackLanguage({
        storage: storageWith({}),
        browserLanguage: "fr-FR",
      }),
    ).toBe("en");
  });

  it("persists only the non-sensitive language preference", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    });

    rememberManualLanguage("hi");
    rememberDetectedLanguage("en");

    expect(store.get(TINYASR_MANUAL_LANGUAGE_KEY)).toBe("hi");
    expect(store.get(TINYASR_LAST_DETECTED_LANGUAGE_KEY)).toBe("en");
  });
});
