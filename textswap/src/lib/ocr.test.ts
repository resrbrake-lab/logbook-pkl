import { describe, expect, it } from "vitest";
import { cleanOcrText, ocrScale, shouldInvert } from "./ocr";

describe("cleanOcrText", () => {
  it("trims, collapses spaces and drops empty lines", () => {
    expect(cleanOcrText("  SUNDAY   BRUNCH \r\n\n  Every  Sunday \n")).toBe("SUNDAY BRUNCH\nEvery Sunday");
  });
  it("strips border artifacts at line edges but keeps inner punctuation", () => {
    expect(cleanOcrText("| SUNDAY BRUNCH |")).toBe("SUNDAY BRUNCH");
    expect(cleanOcrText("_ Avocado Toast $12 |")).toBe("Avocado Toast $12");
    expect(cleanOcrText("Mon | Tue")).toBe("Mon | Tue");
  });
  it("returns empty for whitespace", () => {
    expect(cleanOcrText(" \n\t ")).toBe("");
  });
});

describe("shouldInvert", () => {
  it("inverts dark backgrounds only", () => {
    expect(shouldInvert(40)).toBe(true);
    expect(shouldInvert(127)).toBe(true);
    expect(shouldInvert(128)).toBe(false);
    expect(shouldInvert(230)).toBe(false);
  });
});

describe("ocrScale", () => {
  it("upscales small crops up to 4x", () => {
    expect(ocrScale(50)).toBe(2);
    expect(ocrScale(10)).toBe(4);
  });
  it("leaves mid-size crops alone and shrinks huge ones", () => {
    expect(ocrScale(300)).toBe(1);
    expect(ocrScale(2400)).toBe(0.5);
  });
  it("handles zero", () => {
    expect(ocrScale(0)).toBe(1);
  });
});
