import type { FontClass } from "@/lib/fonts/types";

/** Lowercase letters and digits only, so spacing, punctuation and case don't count as errors. */
export function normalizeForCompare(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length]!;
}

/** 1 = identical, 0 = nothing in common. Both inputs are normalized first. */
export function similarity(a: string, b: string): number {
  const x = normalizeForCompare(a);
  const y = normalizeForCompare(b);
  if (!x.length && !y.length) return 1;
  return 1 - levenshtein(x, y) / Math.max(x.length, y.length);
}

/**
 * How well `expected` appears somewhere inside `ocr`. The OCR runs on a window
 * that may hold neighbouring text, so we score the best matching stretch.
 */
export function bestWindowSimilarity(expected: string, ocr: string): number {
  const e = normalizeForCompare(expected);
  const o = normalizeForCompare(ocr);
  if (!e.length) return 1;
  if (!o.length) return 0;
  if (o.includes(e)) return 1;
  let best = similarity(e, o);
  const slack = Math.max(1, Math.round(e.length * 0.2));
  for (let len = Math.max(1, e.length - slack); len <= Math.min(o.length, e.length + slack); len++) {
    for (let i = 0; i + len <= o.length; i++) {
      best = Math.max(best, 1 - levenshtein(e, o.slice(i, i + len)) / Math.max(e.length, len));
    }
  }
  return best;
}

/** Minimum score by font class. Decorative faces confuse OCR, so the bar is lower. */
export const THRESHOLDS: Record<FontClass, number> = {
  sans: 0.8,
  serif: 0.8,
  mono: 0.8,
  display: 0.65,
  script: 0,
};

export type Verification = {
  score: number;
  threshold: number;
  passed: boolean;
  /** Script lettering can't be checked reliably: the result is shown but never fails the edit. */
  advisory: boolean;
};

export function verifyText(expected: string, ocrText: string, fontClass: FontClass): Verification {
  const score = Math.round(bestWindowSimilarity(expected, ocrText) * 1000) / 1000;
  const advisory = fontClass === "script";
  const threshold = THRESHOLDS[fontClass];
  return { score, threshold, advisory, passed: advisory || score >= threshold };
}
