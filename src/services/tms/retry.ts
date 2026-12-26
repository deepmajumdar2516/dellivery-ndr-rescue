import { TmsApiError } from "./types";

export interface RetryOptions {
  maxAttempts?: number; // total attempts including initial (default 3)
  baseDelayMs?: number;
  maxDelayMs?: number;
  sleepFn?: (ms: number) => Promise<void>;
  onRetry?: (attempt: number, delayMs: number, err: unknown) => void;
  shouldRetry?: (err: unknown) => boolean;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function computeBackoffWithJitter(
  attempt: number,
  baseDelayMs: number,
  maxDelayMs: number,
  retryAfterMs?: number
): number {
  if (retryAfterMs !== undefined && retryAfterMs > 0) {
    return Math.min(maxDelayMs, retryAfterMs);
  }
  const exp = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, attempt - 1));
  const jitter = Math.floor(Math.random() * Math.max(50, exp * 0.35));
  return Math.min(maxDelayMs, exp + jitter);
}

/**
 * Executes an async operation with exponential backoff + jitter.
 * Strictly capped at maxAttempts (default 3) for transient failures (5xx, 429, network).
 */
export async function withRetry<T>(
  operation: (attempt: number) => Promise<T>,
  opts?: RetryOptions
): Promise<T> {
  const maxAttempts = Math.min(3, Math.max(1, opts?.maxAttempts ?? 3));
  const baseDelayMs = opts?.baseDelayMs ?? 300;
  const maxDelayMs = opts?.maxDelayMs ?? 8000;
  const sleepFn = opts?.sleepFn ?? defaultSleep;
  const shouldRetry =
    opts?.shouldRetry ?? ((err: unknown) => err instanceof TmsApiError && err.isRetryable);

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await operation(attempt);
    } catch (err) {
      lastError = err;
      if (attempt >= maxAttempts || !shouldRetry(err)) {
        throw err;
      }
      const retryAfter = err instanceof TmsApiError ? err.retryAfterMs : undefined;
      const delayMs = computeBackoffWithJitter(attempt, baseDelayMs, maxDelayMs, retryAfter);
      opts?.onRetry?.(attempt, delayMs, err);
      await sleepFn(delayMs);
    }
  }
  throw lastError;
}

export function parseRetryAfterMs(headerValue: string | null): number | undefined {
  if (!headerValue) return undefined;
  const asSeconds = Number(headerValue);
  if (!Number.isNaN(asSeconds) && asSeconds >= 0) {
    return Math.round(asSeconds * 1000);
  }
  const dateMs = Date.parse(headerValue);
  if (!Number.isNaN(dateMs)) {
    return Math.max(0, dateMs - Date.now());
  }
  return undefined;
}
