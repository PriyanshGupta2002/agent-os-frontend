import { describe, expect, it } from "vitest";

import { apiError, errorDetail, retryAfterSeconds } from "./errors";

describe("errorDetail", () => {
  it("uses a string detail from the backend", () => {
    expect(errorDetail({ detail: "Nope" }, "Fallback")).toBe("Nope");
  });

  it("falls back for non-string details instead of stringifying them", () => {
    expect(errorDetail({ detail: [{ msg: "bad" }] }, "Fallback")).toBe(
      "Fallback",
    );
    expect(errorDetail({ detail: 42 }, "Fallback")).toBe("Fallback");
    expect(errorDetail({ detail: "  " }, "Fallback")).toBe("Fallback");
    expect(errorDetail(null, "Fallback")).toBe("Fallback");
  });
});

describe("retryAfterSeconds", () => {
  it("parses delay-seconds", () => {
    expect(
      retryAfterSeconds(new Headers({ "Retry-After": "60" })),
    ).toBe(60);
  });

  it("parses an HTTP date", () => {
    const now = Date.parse("Wed, 01 Jan 2026 00:00:00 GMT");
    const headers = new Headers({
      "Retry-After": "Wed, 01 Jan 2026 00:01:00 GMT",
    });
    expect(retryAfterSeconds(headers, now)).toBe(60);
  });

  it("returns undefined for missing or invalid values", () => {
    expect(retryAfterSeconds(new Headers())).toBeUndefined();
    expect(
      retryAfterSeconds(new Headers({ "Retry-After": "soon" })),
    ).toBeUndefined();
  });
});

describe("apiError", () => {
  it("surfaces the retry wait in the message", () => {
    const error = apiError(
      { detail: "Rate limit exceeded" },
      "Fallback",
      new Headers({ "Retry-After": "60" }),
    );
    expect(error.message).toBe(
      "Rate limit exceeded Try again in 60 seconds.",
    );
  });

  it("uses singular wording for one second", () => {
    const error = apiError(
      { detail: "Busy" },
      "Fallback",
      new Headers({ "Retry-After": "1" }),
    );
    expect(error.message).toBe("Busy Try again in 1 second.");
  });
});
