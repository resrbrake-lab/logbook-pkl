import { describe, expect, it } from "vitest";
import {
  MIN_SIZE,
  boxFromPoints,
  boxToPixels,
  isDrawable,
  moveBox,
  resizeBox,
  round2,
  setBoxField,
  type Box,
} from "./selection";

const box: Box = { x: 20, y: 30, w: 40, h: 20 };

describe("boxFromPoints", () => {
  it("normalizes any drag direction", () => {
    expect(boxFromPoints(60, 50, 20, 30)).toEqual(box);
  });
  it("clamps to the image", () => {
    expect(boxFromPoints(-10, -5, 120, 110)).toEqual({ x: 0, y: 0, w: 100, h: 100 });
  });
  it("flags tiny drags as not drawable", () => {
    expect(isDrawable(boxFromPoints(10, 10, 10.5, 10.5))).toBe(false);
    expect(isDrawable(boxFromPoints(10, 10, 20, 20))).toBe(true);
  });
});

describe("moveBox", () => {
  it("moves by delta", () => {
    expect(moveBox(box, 5, -10)).toEqual({ x: 25, y: 20, w: 40, h: 20 });
  });
  it("stops at the edges without resizing", () => {
    expect(moveBox(box, 999, 999)).toEqual({ x: 60, y: 80, w: 40, h: 20 });
    expect(moveBox(box, -999, -999)).toEqual({ x: 0, y: 0, w: 40, h: 20 });
  });
});

describe("resizeBox", () => {
  it("resizes from the south-east corner", () => {
    expect(resizeBox(box, "se", 10, 5)).toEqual({ x: 20, y: 30, w: 50, h: 25 });
  });
  it("resizes from the north-west corner and keeps the opposite corner fixed", () => {
    const r = resizeBox(box, "nw", -10, -10);
    expect(r).toEqual({ x: 10, y: 20, w: 50, h: 30 });
    expect(r.x + r.w).toBe(60);
    expect(r.y + r.h).toBe(50);
  });
  it("edge handles only change one axis", () => {
    expect(resizeBox(box, "e", 10, 99)).toEqual({ x: 20, y: 30, w: 50, h: 20 });
    expect(resizeBox(box, "n", 99, -10)).toEqual({ x: 20, y: 20, w: 40, h: 30 });
  });
  it("never collapses below the minimum size", () => {
    const r = resizeBox(box, "w", 999, 0);
    expect(r.w).toBe(MIN_SIZE);
    expect(r.x + r.w).toBe(60);
    const s = resizeBox(box, "s", 0, -999);
    expect(s.h).toBe(MIN_SIZE);
  });
  it("stays inside the image", () => {
    const r = resizeBox(box, "se", 999, 999);
    expect(r).toEqual({ x: 20, y: 30, w: 80, h: 70 });
  });
});

describe("setBoxField", () => {
  it("keeps the box inside the image", () => {
    expect(setBoxField(box, "x", 90).x).toBe(60);
    expect(setBoxField(box, "w", 90).w).toBe(80);
    expect(setBoxField(box, "y", -5).y).toBe(0);
    expect(setBoxField(box, "h", 0).h).toBe(MIN_SIZE);
  });
  it("treats NaN as zero", () => {
    expect(setBoxField(box, "x", NaN).x).toBe(0);
  });
});

describe("helpers", () => {
  it("round2", () => {
    expect(round2(33.300000000000004)).toBe(33.3);
  });
  it("boxToPixels maps percent to natural pixels and stays in bounds", () => {
    expect(boxToPixels({ x: 10, y: 20, w: 50, h: 10 }, 800, 1000)).toEqual({
      sx: 80,
      sy: 200,
      sw: 400,
      sh: 100,
    });
    const edge = boxToPixels({ x: 90, y: 90, w: 10, h: 10 }, 801, 1001);
    expect(edge.sx + edge.sw).toBeLessThanOrEqual(801);
    expect(edge.sy + edge.sh).toBeLessThanOrEqual(1001);
  });
});
