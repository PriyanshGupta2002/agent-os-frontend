import { describe, expect, it } from "vitest";

import {
  TINYASR_DETECTION_CHECKPOINTS,
  TINYASR_FINAL_DETECTION_MIN_PROBABILITY,
  applyTinyAsrEvents,
  createTranscriptState,
  formatTinyAsrWords,
  getTranscriptText,
  insertTranscriptIntoDraft,
} from "./tinyasr-protocol";

function word(text: string, start: number, extra?: { join?: boolean }) {
  return { text, start, end: start + 0.2, ...extra };
}

describe("TinyASR transcript event reducer", () => {
  it("updates partial preview without duplicating committed words", () => {
    let state = createTranscriptState();
    state = applyTinyAsrEvents(state, [
      { type: "commit", words: [word("Hello", 0)] },
    ]);
    expect(getTranscriptText(state)).toBe("Hello");

    state = applyTinyAsrEvents(state, [
      {
        type: "partial",
        open: [word("wor", 0.4)],
        tail: [word("ld", 0.6, { join: true })],
      },
    ]);
    expect(getTranscriptText(state)).toBe("Hello world");

    state = applyTinyAsrEvents(state, [
      { type: "commit", words: [word("world", 0.4)] },
    ]);
    expect(getTranscriptText(state)).toBe("Hello world");

    state = applyTinyAsrEvents(state, [
      { type: "partial", open: [word("again", 0.9)], tail: [] },
    ]);
    expect(getTranscriptText(state)).toBe("Hello world again");
  });

  it("replaces finalized text on replace events", () => {
    let state = createTranscriptState();
    state = applyTinyAsrEvents(state, [
      { type: "commit", words: [word("old", 0)] },
      { type: "partial", open: [word("draft", 0.4)], tail: [] },
    ]);
    state = applyTinyAsrEvents(state, [
      { type: "replace", words: [word("corrected", 0), word("text", 0.4)] },
    ]);
    expect(getTranscriptText(state)).toBe("corrected text");
  });

  it("handles end-of-utterance events without changing transcript text", () => {
    let state = createTranscriptState();
    state = applyTinyAsrEvents(state, [
      { type: "commit", words: [word("Done.", 0)] },
      { type: "eou", at: 1.2, p: 0.91 },
    ]);
    expect(getTranscriptText(state)).toBe("Done.");
    expect(state.lastEou).toEqual({ at: 1.2, p: 0.91 });
  });

  it("formats join flags and paragraph newlines like the official web demo", () => {
    expect(
      formatTinyAsrWords([
        word("Hello", 0),
        word(",", 0.2, { join: true }),
        word("world", 0.4),
        word("\n\n", 0.8),
        word("Next", 1.0),
      ]),
    ).toBe("Hello, world\n\nNext");
  });
});

describe("insertTranscriptIntoDraft", () => {
  it("appends to the existing draft without destroying it", () => {
    expect(insertTranscriptIntoDraft("Existing draft", "hello world")).toBe(
      "Existing draft hello world",
    );
  });

  it("inserts at the captured cursor or selected replacement range", () => {
    expect(
      insertTranscriptIntoDraft("Hello world", "there", { start: 6, end: 6 }),
    ).toBe("Hello there world");
    expect(
      insertTranscriptIntoDraft("Hello old text", "new", { start: 6, end: 14 }),
    ).toBe("Hello new");
  });

  it("keeps an empty transcript from modifying the draft", () => {
    expect(insertTranscriptIntoDraft("Keep me", "   ")).toBe("Keep me");
  });
});

describe("TinyASR language detection constants", () => {
  it("uses the documented confidence thresholds and final 0.40 fallback", () => {
    expect(TINYASR_DETECTION_CHECKPOINTS).toEqual([
      { seconds: 1, minProbability: 0.85 },
      { seconds: 2, minProbability: 0.75 },
      { seconds: 5, minProbability: 0.6 },
      { seconds: 10, minProbability: 0.6 },
      { seconds: 20, minProbability: 0.6 },
    ]);
    expect(TINYASR_FINAL_DETECTION_MIN_PROBABILITY).toBe(0.4);
  });
});
