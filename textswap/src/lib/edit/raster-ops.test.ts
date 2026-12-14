import { describe, expect, it } from "vitest";
import { blendWithinMask, identicalOutsideMask, overlayWithinMask } from "./composite";
import { pushPullInpaint } from "./inpaint-local";
import { boxBlur, maskArea, rasterizePolygons, unionMasks } from "./mask";
import { createRaster, extractRect, insertRect, type Pt, type Raster } from "./raster";
import { busyFraction, edgeMap, measureFreeBelow } from "./regions";
import { solveHomography } from "./homography";

const rectPoly = (x: number, y: number, w: number, h: number): Pt[] => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];

function noisy(w: number, h: number, f: (x: number, y: number) => [number, number, number]): Raster {
  const r = createRaster(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) r.data.set([...f(x, y), 255], (y * w + x) * 4);
  return r;
}

describe("rasterizePolygons", () => {
  it("fills a rectangle", () => {
    const m = rasterizePolygons(20, 20, [rectPoly(5, 5, 10, 10)]);
    expect(maskArea(m)).toBe(100);
    expect(m[7 * 20 + 7]).toBe(255);
    expect(m[2 * 20 + 2]).toBe(0);
  });
  it("dilates outward", () => {
    const plain = maskArea(rasterizePolygons(40, 40, [rectPoly(10, 10, 20, 10)]));
    const grown = maskArea(rasterizePolygons(40, 40, [rectPoly(10, 10, 20, 10)], { dilate: 3 }));
    expect(grown).toBeGreaterThan(plain + 100);
  });
  it("applies a window offset", () => {
    const m = rasterizePolygons(10, 10, [rectPoly(105, 205, 4, 4)], { offset: { x: 100, y: 200 } });
    expect(m[6 * 10 + 6]).toBe(255);
    expect(maskArea(m)).toBe(16);
  });
  it("unions masks", () => {
    const a = rasterizePolygons(10, 10, [rectPoly(0, 0, 3, 3)]);
    const b = rasterizePolygons(10, 10, [rectPoly(5, 5, 3, 3)]);
    expect(maskArea(unionMasks(a, b))).toBe(18);
  });
  it("box blur keeps a flat field flat", () => {
    const flat = new Uint8Array(100).fill(200);
    expect(Array.from(boxBlur(flat, 10, 10, 2)).every((v) => v === 200)).toBe(true);
  });
});

describe("compositing", () => {
  const base = noisy(30, 30, (x, y) => [x * 8, y * 8, 100]);
  const patch = noisy(30, 30, () => [255, 0, 0]);
  const mask = rasterizePolygons(30, 30, [rectPoly(10, 10, 10, 10)]);

  it("leaves every pixel outside the mask byte-identical", () => {
    const out = blendWithinMask(base, patch, mask, 2);
    expect(identicalOutsideMask(base, out, mask)).toBe(true);
    // ... and changes the center
    const c = (15 * 30 + 15) * 4;
    expect(out.data[c]).toBe(255);
    expect(out.data[c + 1]).toBe(0);
  });

  it("feathers the inside edge toward the base", () => {
    const out = blendWithinMask(base, patch, mask, 3);
    const edge = (10 * 30 + 10) * 4;
    expect(out.data[edge]).toBeLessThan(255);
  });

  it("overlays text only inside the mask and only where alpha > 0", () => {
    const text = createRaster(30, 30);
    for (let y = 0; y < 30; y++) for (let x = 0; x < 30; x++) text.data.set([0, 0, 0, 255], (y * 30 + x) * 4); // opaque everywhere
    const out = overlayWithinMask(base, text, mask);
    expect(identicalOutsideMask(base, out, mask)).toBe(true);
    expect(out.data[(15 * 30 + 15) * 4]).toBe(0);
    const clear = createRaster(30, 30); // fully transparent
    expect(Array.from(overlayWithinMask(base, clear, mask).data)).toEqual(Array.from(base.data));
  });

  it("insertRect and extractRect are inverse", () => {
    const win = extractRect(base, { x: 5, y: 6, w: 8, h: 9 });
    const copy = createRaster(30, 30);
    insertRect(copy, win, 5, 6);
    expect(Array.from(extractRect(copy, { x: 5, y: 6, w: 8, h: 9 }).data)).toEqual(Array.from(win.data));
  });
});

describe("pushPullInpaint", () => {
  it("restores a smooth gradient inside a hole", () => {
    const grad = noisy(80, 60, (x, y) => [x * 3, y * 4, 128]);
    const mask = rasterizePolygons(80, 60, [rectPoly(25, 20, 30, 15)]);
    const damaged = { ...grad, data: grad.data.slice() };
    for (let i = 0; i < mask.length; i++) if (mask[i]) damaged.data.set([255, 255, 255, 255], i * 4);
    const fixed = pushPullInpaint(damaged, mask);
    let err = 0;
    let n = 0;
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i]) continue;
      for (let c = 0; c < 3; c++) err += Math.abs(fixed.data[i * 4 + c]! - grad.data[i * 4 + c]!);
      n += 3;
    }
    expect(err / n).toBeLessThan(10); // mean error per channel, out of 255
  });

  it("does not touch pixels outside the hole and is deterministic", () => {
    const img = noisy(40, 40, (x) => [x * 6, 90, 40]);
    const mask = rasterizePolygons(40, 40, [rectPoly(10, 10, 10, 10)]);
    const a = pushPullInpaint(img, mask, 7);
    const b = pushPullInpaint(img, mask, 7);
    expect(identicalOutsideMask(img, a, mask)).toBe(true);
    expect(Array.from(a.data)).toEqual(Array.from(b.data));
  });

  it("fills a flat background with that color", () => {
    const img = noisy(40, 40, () => [30, 80, 60]);
    const mask = rasterizePolygons(40, 40, [rectPoly(10, 10, 20, 10)]);
    const out = pushPullInpaint(img, mask);
    const i = (15 * 40 + 20) * 4;
    expect(Math.abs(out.data[i]! - 30)).toBeLessThanOrEqual(1);
    expect(Math.abs(out.data[i + 1]! - 80)).toBeLessThanOrEqual(1);
  });
});

describe("free space detection", () => {
  // 100x100 white page, a black bar at rows 60-70 (another element).
  const page = noisy(100, 100, (_x, y) => (y >= 60 && y < 70 ? [0, 0, 0] : [255, 255, 255]));
  const edges = edgeMap(page);
  const H = solveHomography(
    [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 10 }, { x: 0, y: 10 }],
    [{ x: 20, y: 20 }, { x: 60, y: 20 }, { x: 60, y: 30 }, { x: 20, y: 30 }],
  )!;

  it("sees a clean strip as clear and a bar as busy", () => {
    expect(busyFraction(edges, 100, 100, rectPoly(20, 32, 40, 10))).toBe(0);
    expect(busyFraction(edges, 100, 100, rectPoly(20, 58, 40, 14))).toBeGreaterThan(0.015);
  });

  it("measures the empty space below up to the next element", () => {
    const free = measureFreeBelow({ edges, imgW: 100, imgH: 100, H, planeW: 40, planeH: 10, maxExtra: 80, step: 2 });
    // text area ends at y=30, bar edge is at y=60 => about 30px free (minus the edge blur)
    expect(free).toBeGreaterThanOrEqual(26);
    expect(free).toBeLessThanOrEqual(30);
  });

  it("stops at another selection", () => {
    const free = measureFreeBelow({
      edges, imgW: 100, imgH: 100, H, planeW: 40, planeH: 10, maxExtra: 80, step: 2,
      obstacles: [{ x: 0, y: 40, w: 100, h: 10 }],
    });
    expect(free).toBeLessThanOrEqual(10);
  });

  it("stops at the image border", () => {
    const blank = noisy(100, 50, () => [255, 255, 255]);
    const free = measureFreeBelow({ edges: edgeMap(blank), imgW: 100, imgH: 50, H, planeW: 40, planeH: 10, maxExtra: 80, step: 2 });
    expect(free).toBeLessThanOrEqual(20);
  });

  it("treats a smooth gradient/texture background as clear", () => {
    const grad = noisy(100, 100, (x, y) => [100 + x / 4, 120 + y / 4, 90]);
    expect(busyFraction(edgeMap(grad), 100, 100, rectPoly(10, 10, 80, 40))).toBe(0);
  });
});
