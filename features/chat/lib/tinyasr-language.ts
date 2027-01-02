import type { VoiceLanguage } from "./tinyasr-protocol";

export const TINYASR_LAST_DETECTED_LANGUAGE_KEY =
  "agentos.tinyasr.lastDetectedLanguage";
export const TINYASR_MANUAL_LANGUAGE_KEY =
  "agentos.tinyasr.manualLanguage";

interface LanguageStorage {
  getItem(key: string): string | null;
}

export function isVoiceLanguage(value: unknown): value is VoiceLanguage {
  return value === "en" || value === "hi";
}

function readStoredLanguage(
  storage: LanguageStorage | null | undefined,
  key: string,
): VoiceLanguage | null {
  if (!storage) return null;
  try {
    const value = storage.getItem(key);
    return isVoiceLanguage(value) ? value : null;
  } catch {
    return null;
  }
}

function writeStoredLanguage(key: string, language: VoiceLanguage): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(key, language);
  } catch {
    // Storage can be blocked in private browsing or by quota policy.
  }
}

export function resolveFallbackLanguage(options: {
  storage?: LanguageStorage | null;
  browserLanguage?: string;
} = {}): VoiceLanguage {
  const storage =
    options.storage !== undefined
      ? options.storage
      : typeof localStorage !== "undefined"
        ? localStorage
        : null;

  const lastDetected = readStoredLanguage(
    storage,
    TINYASR_LAST_DETECTED_LANGUAGE_KEY,
  );
  if (lastDetected) return lastDetected;

  const manual = readStoredLanguage(storage, TINYASR_MANUAL_LANGUAGE_KEY);
  if (manual) return manual;

  const browserLanguage = (
    options.browserLanguage ??
    (typeof navigator !== "undefined" ? navigator.language : "")
  ).toLowerCase();
  if (browserLanguage.startsWith("hi")) return "hi";
  if (browserLanguage.startsWith("en")) return "en";

  return "en";
}

export function rememberDetectedLanguage(language: VoiceLanguage): void {
  writeStoredLanguage(TINYASR_LAST_DETECTED_LANGUAGE_KEY, language);
}

export function rememberManualLanguage(language: VoiceLanguage): void {
  writeStoredLanguage(TINYASR_MANUAL_LANGUAGE_KEY, language);
}
