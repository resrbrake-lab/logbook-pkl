import { describe, expect, it } from "vitest";
import { applyHomography, invertHomography, solveHomography, warpRaster, type Mat3 } from "./homography";
import { createRaster, type Pt } from "./raster";

const rect = (w: number, h: number): Pt[] => [
  { x: 0, y: 0 },
  { x: w, y: 0 },
  { x: w, y: h },
  { x: 0, y: h },
];
const close = (a: Pt, b: Pt, d = 1e-6) => {
  expect(a.x).toBeCloseTo(b.x, 5);
  expect(a.y).toBeCloseTo(b.y, 5);
  void d;
};

describe("solveHomography", () => {
  it("maps identity to identity", () => {
    const H = solveHomography(rect(100, 50), rect(100, 50))!;
    close(applyHomography(H, { x: 33, y: 21 }), { x: 33, y: 21 });
  });

  it("recovers a pure translation", () => {
    const dst = rect(100, 50).map((p) => ({ x: p.x + 40, y: p.y + 7 }));
    const H = solveHomography(rect(100, 50), dst)!;
    close(applyHomography(H, { x: 10, y: 10 }), { x: 50, y: 17 });
  });

  it("recovers a rotation", () => {
    const a = (30 * Math.PI) / 180;
    const rot = (p: Pt): Pt => ({ x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) });
    const H = solveHomography(rect(200, 40), rect(200, 40).map(rot))!;
    close(applyHomography(H, { x: 70, y: 15 }), rot({ x: 70, y: 15 }));
  });

  it("maps all four source corners exactly onto a perspective quad", () => {
    const quad: Pt[] = [
      { x: 20, y: 10 },
      { x: 180, y: 0 },
      { x: 200, y: 90 },
      { x: 0, y: 80 },
    ];
    const H = solveHomography(rect(160, 60), quad)!;
    rect(160, 60).forEach((p, i) => close(applyHomography(H, p), quad[i]!));
  });

  it("keeps straight lines straight (midpoint of an edge lies on the quad edge)", () => {
    const quad: Pt[] = [
      { x: 20, y: 10 },
      { x: 180, y: 0 },
      { x: 200, y: 90 },
      { x: 0, y: 80 },
    ];
    const H = solveHomography(rect(160, 60), quad)!;
    const m = applyHomography(H, { x: 80, y: 0 }); // on the top edge
    const cross = (180 - 20) * (m.y - 10) - (0 - 10) * (m.x - 20);
    expect(Math.abs(cross)).toBeLessThan(1e-6);
  });

  it("returns null for degenerate input", () => {
    const line: Pt[] = [0, 1, 2, 3].map((i) => ({ x: i, y: i }));
    expect(solveHomography(line, rect(10, 10))).toBeNull();
    expect(solveHomography(rect(1, 1).slice(0, 3), rect(1, 1))).toBeNull();
  });
});

describe("invertHomography", () => {
  it("round-trips points", () => {
    const quad: Pt[] = [
      { x: 20, y: 10 },
      { x: 180, y: 0 },
      { x: 200, y: 90 },
      { x: 0, y: 80 },
    ];
    const H = solveHomography(rect(160, 60), quad)!;
    const inv = invertHomography(H)!;
    const p = { x: 55, y: 22 };
    close(applyHomography(inv, applyHomography(H, p)), p);
  });
  it("returns null for a singular matrix", () => {
    expect(invertHomography([1, 2, 3, 2, 4, 6, 0, 0, 1] as Mat3)).toBeNull();
  });
});

describe("warpRaster", () => {
  const solid = (w: number, h: number, rgba: number[]) => {
    const r = createRaster(w, h);
    for (let i = 0; i < w * h; i++) r.data.set(rgba, i * 4);
    return r;
  };

  it("translates a solid block without altering its color", () => {
    const H = solveHomography(rect(10, 10), rect(10, 10).map((p) => ({ x: p.x + 5, y: p.y + 3 })))!;
    const out = warpRaster(solid(10, 10, [200, 10, 30, 255]), H, 30, 20);
    const px = (x: number, y: number) => Array.from(out.data.subarray((y * 30 + x) * 4, (y * 30 + x) * 4 + 4));
    expect(px(10, 8)).toEqual([200, 10, 30, 255]);
    expect(px(2, 2)[3]).toBe(0); // outside the placed block
    expect(px(25, 15)[3]).toBe(0);
  });

  it("fills exactly the target quad for a perspective warp", () => {
    const quad: Pt[] = [
      { x: 10, y: 5 },
      { x: 50, y: 0 },
      { x: 55, y: 30 },
      { x: 0, y: 28 },
    ];
    const H = solveHomography(rect(20, 10), quad)!;
    const out = warpRaster(solid(20, 10, [0, 0, 0, 255]), H, 60, 40);
    const alpha = (x: number, y: number) => out.data[(y * 60 + x) * 4 + 3]!;
    expect(alpha(30, 15)).toBe(255); // well inside
    expect(alpha(2, 35)).toBe(0); // outside
    expect(alpha(58, 2)).toBe(0);
  });
});
