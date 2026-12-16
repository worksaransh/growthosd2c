// A small in-memory limiter for the API routes: at most `limit` calls per `windowMs` for one key (a user id).
// It lives in this process only, which is right for the one-computer setup this app runs on; behind several
// servers it would need a shared store.

const hits = new Map<string, number[]>();

export function allow(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (v.every((t) => now - t >= windowMs)) hits.delete(k);
  return true;
}

export const API_LIMIT = 300;
export const API_WINDOW_MS = 60_000;

/** Test hook. */
export function resetRateLimits(): void {
  hits.clear();
}
