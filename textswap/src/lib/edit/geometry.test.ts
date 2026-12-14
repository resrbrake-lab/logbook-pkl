import { describe, expect, it } from "vitest";
import { planeSize, planeToImage, rectQuad, resizeQuadHeight } from "./geometry";
import { applyHomography } from "./homography";

describe("quad geometry", () => {
  it("measures a rectangle", () => {
    expect(planeSize(rectQuad(10, 20, 200, 40))).toEqual({ w: 200, h: 40 });
  });
  it("grows a rectangle's height around its center", () => {
    const q = resizeQuadHeight(rectQuad(10, 20, 200, 40), 100);
    expect(q[0]).toEqual({ x: 10, y: -10 });
    expect(q[3]).toEqual({ x: 10, y: 90 });
    expect(planeSize(q).h).toBeCloseTo(100);
  });
  it("grows along the slanted edges of a rotated quad", () => {
    const q = resizeQuadHeight([{ x: 0, y: 0 }, { x: 100, y: 10 }, { x: 98, y: 50 }, { x: -2, y: 40 }], 80);
    expect(planeSize(q).h).toBeCloseTo(80, 3);
    expect(planeSize(q).w).toBeCloseTo(planeSize([{ x: 0, y: 0 }, { x: 100, y: 10 }, { x: 98, y: 50 }, { x: -2, y: 40 }]).w, 3);
  });
  it("maps plane corners onto the quad, including a window offset", () => {
    const q = rectQuad(100, 200, 80, 30);
    const H = planeToImage(q, 80, 30, { x: 90, y: 190 })!;
    expect(applyHomography(H, { x: 0, y: 0 })).toEqual({ x: 10, y: 10 });
    const br = applyHomography(H, { x: 80, y: 30 });
    expect(br.x).toBeCloseTo(90);
    expect(br.y).toBeCloseTo(40);
  });
  it("accounts for supersampling", () => {
    const H = planeToImage(rectQuad(0, 0, 80, 30), 80, 30, { x: 0, y: 0 }, 2)!;
    const p = applyHomography(H, { x: 160, y: 60 });
    expect(p.x).toBeCloseTo(80);
    expect(p.y).toBeCloseTo(30);
  });
});

import { extendQuadDown } from "./geometry";
describe("extendQuadDown", () => {
  it("keeps the top edge and lengthens the sides", () => {
    const q = extendQuadDown(rectQuad(10, 20, 200, 40), 100);
    expect(q[0]).toEqual({ x: 10, y: 20 });
    expect(q[1]).toEqual({ x: 210, y: 20 });
    expect(q[2]).toEqual({ x: 210, y: 120 });
    expect(q[3]).toEqual({ x: 10, y: 120 });
  });
  it("does nothing when not growing", () => {
    const base = rectQuad(0, 0, 10, 10);
    expect(extendQuadDown(base, 5)).toBe(base);
  });
});
