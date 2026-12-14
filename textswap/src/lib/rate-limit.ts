/**
 * Sliding-window limiter, in memory. Fine for one server instance; Stage 7
 * replaces it with a shared store (the state here is lost on restart and not
 * shared across instances).
 */
const hits = new Map<string, number[]>();

export type RateResult = { ok: boolean; remaining: number; retryAfterSec: number };

export function rateLimit(
  key: string,
  opts: { limit: number; windowMs: number; now?: number },
): RateResult {
  const now = opts.now ?? Date.now();
  const cutoff = now - opts.windowMs;
  const recent = (hits.get(key) ?? []).filter((t) => t > cutoff);

  if (recent.length >= opts.limit) {
    hits.set(key, recent);
    const retryAfterSec = Math.max(1, Math.ceil((recent[0]! + opts.windowMs - now) / 1000));
    return { ok: false, remaining: 0, retryAfterSec };
  }
  recent.push(now);
  hits.set(key, recent);

  // Opportunistic cleanup so the map cannot grow without bound.
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (v.every((t) => t <= cutoff)) hits.delete(k);
  }
  return { ok: true, remaining: opts.limit - recent.length, retryAfterSec: 0 };
}

export const __resetRateLimit = () => hits.clear();
