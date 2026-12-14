import { rasterizePolygons } from "./mask";
import type { Mat3 } from "./homography";
import { applyHomography } from "./homography";
import { boundsOf, type Pt, type Raster, type Rect } from "./raster";

/** Sobel-style gradient magnitude (0..255) of the image luminance. */
export function edgeMap(r: Raster): Uint8Array {
  const { width: w, height: h, data } = r;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lum[i] = 0.299 * data[i * 4]! + 0.587 * data[i * 4 + 1]! + 0.114 * data[i * 4 + 2]!;
  const out = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = lum[i - w + 1]! + 2 * lum[i + 1]! + lum[i + w + 1]! - lum[i - w - 1]! - 2 * lum[i - 1]! - lum[i + w - 1]!;
      const gy = lum[i + w - 1]! + 2 * lum[i + w]! + lum[i + w + 1]! - lum[i - w - 1]! - 2 * lum[i - w]! - lum[i - w + 1]!;
      out[i] = Math.min(255, (Math.abs(gx) + Math.abs(gy)) / 4);
    }
  }
  return out;
}

/** Gradient strength above which a pixel counts as "something is drawn here". */
export const BUSY_EDGE = 40;
/** A region is clear when fewer than this share of its pixels are busy. */
export const BUSY_FRACTION = 0.015;

const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Share of busy pixels inside a polygon. */
export function busyFraction(edges: Uint8Array, imgW: number, imgH: number, polygon: Pt[]): number {
  const b = boundsOf(polygon);
  const x0 = Math.max(0, Math.floor(b.x));
  const y0 = Math.max(0, Math.floor(b.y));
  const x1 = Math.min(imgW, Math.ceil(b.x + b.w));
  const y1 = Math.min(imgH, Math.ceil(b.y + b.h));
  const w = x1 - x0;
  const h = y1 - y0;
  if (w <= 0 || h <= 0) return 1;
  const mask = rasterizePolygons(w, h, [polygon], { offset: { x: x0, y: y0 } });
  let inside = 0;
  let busy = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue;
      inside++;
      if (edges[(y0 + y) * imgW + x0 + x]! > BUSY_EDGE) busy++;
    }
  }
  return inside === 0 ? 1 : busy / inside;
}

export type FreeBelowInput = {
  edges: Uint8Array;
  imgW: number;
  imgH: number;
  /** Maps plane coordinates (x right, y down, origin at the plane's top-left) to image px. */
  H: Mat3;
  planeW: number;
  planeH: number;
  /** Largest extra height to test, in plane px. */
  maxExtra: number;
  step: number;
  /** Axis-aligned rectangles (image px) that must not be entered, e.g. other selections. */
  obstacles?: Rect[];
};

/**
 * How far (in plane px) the text area can grow downward before it would hit
 * something drawn, another selection, or the edge of the image.
 */
export function measureFreeBelow(inp: FreeBelowInput): number {
  let free = 0;
  for (let d = inp.step; d <= inp.maxExtra + 1e-6; d += inp.step) {
    const top = inp.planeH + free;
    const bottom = inp.planeH + d;
    const strip = [
      { x: 0, y: top },
      { x: inp.planeW, y: top },
      { x: inp.planeW, y: bottom },
      { x: 0, y: bottom },
    ].map((p) => applyHomography(inp.H, p));

    const bb = boundsOf(strip);
    if (bb.x < 0 || bb.y < 0 || bb.x + bb.w > inp.imgW || bb.y + bb.h > inp.imgH) break;
    if ((inp.obstacles ?? []).some((o) => overlaps(bb, o))) break;
    if (busyFraction(inp.edges, inp.imgW, inp.imgH, strip) > BUSY_FRACTION) break;
    free = d;
  }
  return free;
}
