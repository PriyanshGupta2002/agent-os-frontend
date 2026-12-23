const RATE_LIMIT_RESPONSE_HEADERS = [
  "Retry-After",
  "X-RateLimit-Limit",
  "X-RateLimit-Remaining",
] as const;

export function forwardIdempotencyKey(
  request: Request,
  headers?: HeadersInit,
): Headers {
  const forwarded = new Headers(headers);
  const key = request.headers.get("idempotency-key")?.trim();

  if (key) {
    forwarded.set("Idempotency-Key", key);
  }

  return forwarded;
}

export function copyRateLimitHeaders(
  source: Headers,
  target: Headers,
): void {
  for (const name of RATE_LIMIT_RESPONSE_HEADERS) {
    const value = source.get(name);
    if (value !== null && !target.has(name)) {
      target.set(name, value);
    }
  }
}
