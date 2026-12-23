import { describe, expect, it } from "vitest";

import { copyRateLimitHeaders, forwardIdempotencyKey } from "./proxy-headers";

function requestWith(headers: Record<string, string>): Request {
  return new Request("http://localhost/api/test", { headers });
}

describe("forwardIdempotencyKey", () => {
  it("forwards a trimmed key and keeps existing headers", () => {
    const forwarded = forwardIdempotencyKey(
      requestWith({ "Idempotency-Key": "  abc-123  " }),
      { "Content-Type": "application/json" },
    );
    expect(forwarded.get("Idempotency-Key")).toBe("abc-123");
    expect(forwarded.get("Content-Type")).toBe("application/json");
  });

  it("omits the header when the request has no usable key", () => {
    expect(
      forwardIdempotencyKey(requestWith({})).get("Idempotency-Key"),
    ).toBeNull();
    expect(
      forwardIdempotencyKey(requestWith({ "Idempotency-Key": "   " })).get(
        "Idempotency-Key",
      ),
    ).toBeNull();
  });
});

describe("copyRateLimitHeaders", () => {
  it("copies rate-limit headers from the backend response", () => {
    const source = new Headers({
      "Retry-After": "60",
      "X-RateLimit-Limit": "10",
      "X-RateLimit-Remaining": "0",
    });
    const target = new Headers();

    copyRateLimitHeaders(source, target);

    expect(target.get("Retry-After")).toBe("60");
    expect(target.get("X-RateLimit-Limit")).toBe("10");
    expect(target.get("X-RateLimit-Remaining")).toBe("0");
  });

  it("does not overwrite headers already present on the target", () => {
    const source = new Headers({ "Retry-After": "60" });
    const target = new Headers({ "Retry-After": "5" });

    copyRateLimitHeaders(source, target);

    expect(target.get("Retry-After")).toBe("5");
  });

  it("leaves headers absent when the backend sent none", () => {
    const target = new Headers();
    copyRateLimitHeaders(new Headers(), target);
    expect(target.get("Retry-After")).toBeNull();
  });
});
