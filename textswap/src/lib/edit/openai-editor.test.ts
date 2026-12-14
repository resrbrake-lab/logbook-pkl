import { describe, expect, it } from "vitest";
import { planApiSize } from "./openai-editor";

describe("planApiSize", () => {
  it("picks the square canvas for a square window", () => {
    expect(planApiSize(300, 300).api).toEqual({ w: 1024, h: 1024 });
  });
  it("picks landscape for a wide window and portrait for a tall one", () => {
    expect(planApiSize(900, 400).api).toEqual({ w: 1536, h: 1024 });
    expect(planApiSize(400, 900).api).toEqual({ w: 1024, h: 1536 });
  });
  it("scales uniformly and centers inside the canvas", () => {
    const f = planApiSize(600, 200);
    expect(f.scaled.w / f.scaled.h).toBeCloseTo(3, 1);
    expect(f.scaled.w).toBeLessThanOrEqual(f.api.w);
    expect(f.scaled.h).toBeLessThanOrEqual(f.api.h);
    expect(f.pad.left * 2 + f.scaled.w).toBeGreaterThanOrEqual(f.api.w - 1);
    expect(f.pad.top * 2 + f.scaled.h).toBeGreaterThanOrEqual(f.api.h - 1);
  });
  it("upscales small windows so the model sees real detail", () => {
    const f = planApiSize(200, 100);
    expect(f.scaled.w).toBeGreaterThan(200);
  });
});
