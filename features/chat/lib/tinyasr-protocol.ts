export type VoiceLanguage = "en" | "hi";
export type VoiceLanguageSelection = "auto" | VoiceLanguage;

export const VOICE_LANGUAGE_OPTIONS = [
  { value: "auto", label: "Auto" },
  { value: "en", label: "English" },
  { value: "hi", label: "Hindi" },
] as const satisfies ReadonlyArray<{
  value: VoiceLanguageSelection;
  label: string;
}>;

export const TINYASR_SAMPLE_RATE = 16000;
export const TINYASR_CHUNK_SAMPLES = 640;
export const TINYASR_CHUNK_MS = 40;
export const TINYASR_MAX_REPLAY_SECONDS = 30;
export const TINYASR_MAX_REPLAY_SAMPLES =
  TINYASR_SAMPLE_RATE * TINYASR_MAX_REPLAY_SECONDS;

export const TINYASR_DETECTION_CHECKPOINTS = [
  { seconds: 1, minProbability: 0.85 },
  { seconds: 2, minProbability: 0.75 },
  { seconds: 5, minProbability: 0.6 },
  { seconds: 10, minProbability: 0.6 },
  { seconds: 20, minProbability: 0.6 },
] as const;

export const TINYASR_FINAL_DETECTION_MIN_PROBABILITY = 0.4;
export const TINYASR_DETECTION_CANDIDATES = "en,hi";

export interface TinyAsrWord {
  text: string;
  start: number;
  end: number;
  join?: boolean;
}

export type TinyAsrEvent =
  | { type: "commit"; words: TinyAsrWord[] }
  | { type: "partial"; open: TinyAsrWord[]; tail: TinyAsrWord[] }
  | { type: "replace"; words: TinyAsrWord[] }
  | { type: "eou"; at: number; p: number };

export interface TranscriptState {
  committedWords: TinyAsrWord[];
  openWords: TinyAsrWord[];
  tailWords: TinyAsrWord[];
  lastEou: { at: number; p: number } | null;
}

export function createTranscriptState(): TranscriptState {
  return {
    committedWords: [],
    openWords: [],
    tailWords: [],
    lastEou: null,
  };
}

export function applyTinyAsrEvents(
  state: TranscriptState,
  events: readonly TinyAsrEvent[],
): TranscriptState {
  let committedWords = state.committedWords;
  let openWords = state.openWords;
  let tailWords = state.tailWords;
  let lastEou = state.lastEou;

  for (const event of events) {
    switch (event.type) {
      case "commit":
        committedWords = [...committedWords, ...(event.words ?? [])];
        openWords = [];
        tailWords = [];
        break;
      case "partial":
        openWords = event.open ?? [];
        tailWords = event.tail ?? [];
        break;
      case "replace":
        committedWords = [...(event.words ?? [])];
        openWords = [];
        tailWords = [];
        break;
      case "eou":
        lastEou = { at: event.at, p: event.p };
        break;
    }
  }

  return { committedWords, openWords, tailWords, lastEou };
}

export function formatTinyAsrWords(words: readonly TinyAsrWord[]): string {
  let text = "";

  words.forEach((word, index) => {
    if (word.text === "\n" || word.text === "\n\n") {
      text += word.text;
      return;
    }

    const needsSpace =
      index > 0 &&
      !word.join &&
      text.length > 0 &&
      !text.endsWith("\n") &&
      !text.endsWith(" ");
    if (needsSpace) text += " ";
    text += word.text;
  });

  return text;
}

export function getTranscriptText(state: TranscriptState): string {
  return formatTinyAsrWords([
    ...state.committedWords,
    ...state.openWords,
    ...state.tailWords,
  ]);
}

export interface DraftAnchor {
  start: number;
  end: number;
}

export function insertTranscriptIntoDraft(
  draft: string,
  transcript: string,
  anchor?: DraftAnchor,
): string {
  const value = transcript.trim();
  if (!value) return draft;

  const start = Math.min(Math.max(anchor?.start ?? draft.length, 0), draft.length);
  const end = Math.min(
    Math.max(anchor?.end ?? start, start),
    draft.length,
  );
  const before = draft.slice(0, start);
  const after = draft.slice(end);
  const prefix =
    before.length > 0 && !/\s$/.test(before) && !/^\s/.test(value) ? " " : "";
  const suffix =
    after.length > 0 && !/^\s/.test(after) && !/\s$/.test(value) ? " " : "";

  return `${before}${prefix}${value}${suffix}${after}`;
}

export interface TinyAsrLanguageDetection {
  detected: boolean;
  language: VoiceLanguage | null;
  probability: number;
}

export type TinyAsrWorkerRequest =
  | { id: number; type: "init-runtime"; wasm: ArrayBuffer }
  | { id: number; type: "load-tinylid"; tinylidGz: ArrayBuffer; vadGz?: ArrayBuffer }
  | { id: number; type: "detect-language"; pcm: ArrayBuffer }
  | {
      id: number;
      type: "load-model";
      language: VoiceLanguage;
      fileName: string;
      modelGz: ArrayBuffer;
      vadGz?: ArrayBuffer;
    }
  | { id: number; type: "start-session"; language: VoiceLanguage }
  | { id: number; type: "audio"; pcm: ArrayBuffer }
  | { id: number; type: "stop-session" }
  | { id: number; type: "cancel-session" }
  | { id: number; type: "dispose" };

export type TinyAsrWorkerResponse =
  | { id: number; type: "runtime-ready"; runtimeVersion: number }
  | { id: number; type: "tinylid-loaded" }
  | {
      id: number;
      type: "language-detected";
      detected: boolean;
      language: VoiceLanguage | null;
      probability: number;
    }
  | {
      id: number;
      type: "model-loaded";
      language: VoiceLanguage;
      fileName: string;
    }
  | { id: number; type: "session-started"; language: VoiceLanguage }
  | { id?: number; type: "events"; events: TinyAsrEvent[] }
  | { id: number; type: "session-finished"; events: TinyAsrEvent[] }
  | { id: number; type: "session-cancelled" }
  | { id: number; type: "disposed" }
  | { id?: number; type: "error"; message: string };

export type TinyAsrDownloadProgress = {
  loaded: number;
  total: number | null;
};

export type VoiceStatus =
  | "idle"
  | "loading-runtime"
  | "downloading-model"
  | "listening"
  | "finalizing"
  | "error";

export type VoiceDetectionStatus =
  | "idle"
  | "detecting"
  | "detected"
  | "manual";

export type VoiceErrorKind =
  | "permission"
  | "unsupported"
  | "model-download"
  | "runtime"
  | "recognition"
  | "microphone";

export interface VoiceError {
  kind: VoiceErrorKind;
  message: string;
}
