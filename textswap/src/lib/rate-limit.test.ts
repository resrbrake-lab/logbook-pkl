import { beforeEach, describe, expect, it } from "vitest";
import { __resetRateLimit, rateLimit } from "./rate-limit";

beforeEach(() => __resetRateLimit());

describe("rateLimit", () => {
  const opts = { limit: 3, windowMs: 60_000 };

  it("allows up to the limit then blocks with a retry time", () => {
    expect(rateLimit("a", { ...opts, now: 0 }).ok).toBe(true);
    expect(rateLimit("a", { ...opts, now: 1000 }).ok).toBe(true);
    const third = rateLimit("a", { ...opts, now: 2000 });
    expect(third).toMatchObject({ ok: true, remaining: 0 });
    const blocked = rateLimit("a", { ...opts, now: 3000 });
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterSec).toBe(57);
  });

  it("frees slots as the window slides", () => {
    for (const t of [0, 1000, 2000]) rateLimit("a", { ...opts, now: t });
    expect(rateLimit("a", { ...opts, now: 60_500 }).ok).toBe(true);
  });

  it("tracks keys independently", () => {
    for (const t of [0, 1, 2]) rateLimit("a", { ...opts, now: t });
    expect(rateLimit("b", { ...opts, now: 3 }).ok).toBe(true);
  });
});
