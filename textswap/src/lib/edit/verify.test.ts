import { describe, expect, it } from "vitest";
import { bestWindowSimilarity, levenshtein, normalizeForCompare, similarity, verifyText } from "./verify";

describe("text comparison", () => {
  it("normalizes case, punctuation, accents and spacing", () => {
    expect(normalizeForCompare("  Café  Déjà-Vu! ")).toBe("cafedejavu");
  });
  it("computes edit distance", () => {
    expect(levenshtein("kitten", "sitting")).toBe(3);
    expect(levenshtein("", "abc")).toBe(3);
  });
  it("scores identical text as 1 regardless of formatting", () => {
    expect(similarity("SATURDAY BRUNCH", "saturday  brunch.")).toBe(1);
  });
  it("finds the expected text inside a noisier OCR result", () => {
    expect(bestWindowSimilarity("SATURDAY BRUNCH", "| SATURDAY BRUNCH | 10am to 2pm")).toBe(1);
  });
  it("tolerates a small OCR slip but not a different word", () => {
    expect(bestWindowSimilarity("SATURDAY BRUNCH", "SATURDAY BRUNCI-I")).toBeGreaterThan(0.8);
    expect(bestWindowSimilarity("SATURDAY BRUNCH", "SUNDAY LUNCH")).toBeLessThan(0.8);
  });
  it("scores empty OCR as 0", () => {
    expect(bestWindowSimilarity("hello", "")).toBe(0);
  });
});

describe("verifyText", () => {
  it("passes a clean match and fails a wrong one for sans", () => {
    expect(verifyText("Brunch", "BRUNCH", "sans").passed).toBe(true);
    expect(verifyText("Brunch", "Lunchbox", "sans").passed).toBe(false);
  });
  it("uses a lower bar for display fonts", () => {
    const ocr = "BRUNCI-I SPECIAI"; // plausible slips
    expect(verifyText("BRUNCH SPECIAL", ocr, "display").passed).toBe(true);
  });
  it("never fails script lettering but marks it advisory", () => {
    const v = verifyText("Brunch", "xxxx", "script");
    expect(v.passed).toBe(true);
    expect(v.advisory).toBe(true);
  });
});
