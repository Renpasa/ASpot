import { HttpError } from './http-error';

interface WindowCounter {
  count: number;
  resetAt: number;
}

const counters = new Map<string, WindowCounter>();

/**
 * Small in-process fixed-window limiter for social write endpoints. It is a
 * bounded abuse guard, not a distributed production rate limiter.
 */
export const enforceRateLimit = (key: string, max: number, windowMs: number): void => {
  const now = Date.now();
  if (counters.size > 10_000) counters.clear();
  const existing = counters.get(key);
  if (!existing || existing.resetAt <= now) {
    counters.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  if (existing.count >= max) {
    throw new HttpError(429, 'Too many requests. Please slow down.');
  }
  existing.count += 1;
};
