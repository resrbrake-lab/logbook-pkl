import { describe, expect, it } from "vitest";
import { alignOffset, blockOffsetY, fitText, horizontalFrame, wrapGreedy, type Measure } from "./layout";

/** Monospace-like measure: every character is 0.5em wide. Deterministic, no fonts needed. */
const measure: Measure = (t, size) => t.length * size * 0.5;

describe("wrapGreedy", () => {
  it("keeps short text on one line", () => {
    expect(wrapGreedy("hello world", 200, measure, 10)).toEqual(["hello world"]);
  });

  it("breaks at word boundaries, greedily", () => {
    // 10px font => 5px per char. 30px => 6 chars per line.
    expect(wrapGreedy("aa bb cc dd", 30, measure, 10)).toEqual(["aa bb", "cc dd"]);
    expect(wrapGreedy("aaa bbb c", 30, measure, 10)).toEqual(["aaa", "bbb c"]);
  });

  it("respects explicit newlines and blank lines", () => {
    expect(wrapGreedy("one\n\ntwo", 200, measure, 10)).toEqual(["one", "", "two"]);
  });

  it("splits a word that is wider than the line", () => {
    const lines = wrapGreedy("abcdefghij", 20, measure, 10); // 4 chars per line
    expect(lines).toEqual(["abcd", "efgh", "ij"]);
    expect(lines.every((l) => measure(l, 10) <= 20)).toBe(true);
  });

  it("collapses repeated whitespace", () => {
    expect(wrapGreedy("a    b", 200, measure, 10)).toEqual(["a b"]);
  });

  it("never produces a line wider than the box", () => {
    const text = "The quick brown fox jumps over the lazy dog and keeps running far away";
    for (const w of [40, 80, 120]) {
      for (const l of wrapGreedy(text, w, measure, 12)) expect(measure(l, 12)).toBeLessThanOrEqual(w);
    }
  });
});

describe("fitText strategies", () => {
  const base = { measure, width: 100, fontSizePx: 20, lineHeight: 1.2, bandHeight: 24, freeBelow: 0 };
  // 20px font => 10px/char => 10 chars per 100px line. One line is 24px tall.

  it("fits at full size when the text is short", () => {
    const r = fitText({ ...base, text: "Short" });
    expect(r).toMatchObject({ ok: true, layout: { strategy: "fits", scale: 1, expandBy: 0 } });
  });

  it("shrinks (down to 85%) before anything else", () => {
    // 11 chars needs 110px at 20px; at 17px (85%) it is 93.5px => one line.
    const r = fitText({ ...base, text: "Hello world" });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.layout.strategy).toBe("shrunk");
      expect(r.layout.scale).toBeGreaterThanOrEqual(0.85);
      expect(r.layout.scale).toBeLessThan(1);
      expect(r.layout.lines).toHaveLength(1);
      expect(r.layout.expandBy).toBe(0);
    }
  });

  it("never goes below 85% of the original size", () => {
    const r = fitText({ ...base, text: "Hello world again", freeBelow: 200 });
    expect(r.ok && r.layout.scale).toBeGreaterThanOrEqual(0.85);
  });

  it("expands downward when shrinking is not enough and space is free", () => {
    const r = fitText({ ...base, text: "Hello brave new world", freeBelow: 100 });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.layout.lines.length).toBeGreaterThan(1);
      expect(r.layout.expandBy).toBeGreaterThan(0);
      expect(r.layout.expandBy).toBeLessThanOrEqual(100);
      expect(["expanded", "shrunk-expanded"]).toContain(r.layout.strategy);
      expect(r.layout.blockHeight).toBeLessThanOrEqual(base.bandHeight + 100 + 0.5);
    }
  });

  it("picks the largest font that fits when it has to expand", () => {
    // Two lines at full size = 48px; band 24 + 30 free = 54 => full size works.
    const r = fitText({ ...base, text: "aaaaaaaa bbbbbbbb", freeBelow: 30 });
    expect(r.ok && r.layout.scale).toBe(1);
    expect(r.ok && r.layout.strategy).toBe("expanded");
  });

  it("reports a collision with a shorter suggestion when there is no room", () => {
    const text = "one two three four five six seven eight nine ten";
    const r = fitText({ ...base, text, freeBelow: 10 });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.reason).toBe("collision");
      expect(r.needed).toBeGreaterThan(r.available);
      expect(r.suggestion.length).toBeGreaterThan(0);
      expect(text.startsWith(r.suggestion.split(" ")[0]!)).toBe(true);
      // The suggestion itself must fit.
      const again = fitText({ ...base, text: r.suggestion, freeBelow: 10 });
      expect(again.ok).toBe(true);
    }
  });

  it("keeps multi-line originals: a longer text grows by whole lines", () => {
    const r = fitText({ ...base, bandHeight: 48, text: "aaaaaaaa bbbbbbbb cccccccc", freeBelow: 40 });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.layout.lines).toHaveLength(3);
  });
});

describe("alignment helpers", () => {
  it("offsets lines by alignment", () => {
    expect(alignOffset("left", 100, 40)).toBe(0);
    expect(alignOffset("center", 100, 40)).toBe(30);
    expect(alignOffset("right", 100, 40)).toBe(60);
  });

  it("anchors the frame where the old text sat", () => {
    // Old text sat at x 20..60 inside a box 0..100.
    expect(horizontalFrame("left", 20, 60, 0, 100)).toEqual({ x: 20, width: 80 });
    expect(horizontalFrame("right", 20, 60, 0, 100)).toEqual({ x: 0, width: 60 });
    expect(horizontalFrame("center", 20, 60, 0, 100)).toEqual({ x: 0, width: 80 });
  });

  it("centers a shorter block vertically and tops a growing one", () => {
    expect(blockOffsetY(100, 40)).toBe(30);
    expect(blockOffsetY(40, 100)).toBe(0);
  });
});
