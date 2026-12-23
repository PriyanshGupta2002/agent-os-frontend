export function errorDetail(payload: unknown, fallback: string): string {
  if (typeof payload === "object" && payload !== null) {
    const record = payload as Record<string, unknown>;
    for (const field of ["detail", "message"] as const) {
      const value = record[field];
      if (typeof value === "string" && value.trim()) {
        return value;
      }
    }
  }
  return fallback;
}

export function retryAfterSeconds(
  headers: Headers,
  now: number = Date.now(),
): number | undefined {
  const raw = headers.get("Retry-After")?.trim();
  if (!raw) {
    return undefined;
  }

  const seconds = Number(raw);
  if (Number.isFinite(seconds)) {
    return Math.max(0, Math.ceil(seconds));
  }

  const at = Date.parse(raw);
  if (Number.isNaN(at)) {
    return undefined;
  }
  return Math.max(0, Math.ceil((at - now) / 1000));
}

export function apiError(
  payload: unknown,
  fallback: string,
  headers?: Headers,
): Error {
  const detail = errorDetail(payload, fallback);
  const wait = headers ? retryAfterSeconds(headers) : undefined;
  if (wait === undefined) {
    return new Error(detail);
  }
  return new Error(
    `${detail} Try again in ${wait} second${wait === 1 ? "" : "s"}.`,
  );
}
