import { createCanvas } from "@napi-rs/canvas";
import type { Pt } from "./raster";

/**
 * Rasterize polygons into a binary mask (255 = inside) of `width x height`.
 * `offset` is subtracted from every point (to move image coordinates into a
 * window). `dilate` grows the shape by that many pixels.
 */
export function rasterizePolygons(
  width: number,
  height: number,
  polygons: Pt[][],
  opts: { offset?: Pt; dilate?: number } = {},
): Uint8Array {
  const ox = opts.offset?.x ?? 0;
  const oy = opts.offset?.y ?? 0;
  const dilate = Math.max(0, opts.dilate ?? 0);
  const canvas = createCanvas(Math.max(1, width), Math.max(1, height));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.strokeStyle = "#fff";
  ctx.lineJoin = "round";
  ctx.lineWidth = dilate * 2;
  for (const poly of polygons) {
    if (poly.length < 3) continue;
    ctx.beginPath();
    poly.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x - ox, p.y - oy) : ctx.lineTo(p.x - ox, p.y - oy)));
    ctx.closePath();
    ctx.fill();
    if (dilate > 0) ctx.stroke();
  }
  const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i++) mask[i] = rgba[i * 4 + 3]! >= 128 ? 255 : 0;
  return mask;
}

export function maskArea(mask: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < mask.length; i++) if (mask[i]) n++;
  return n;
}

export function unionMasks(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = a[i] || b[i] ? 255 : 0;
  return out;
}

/** Separable box blur of a 0..255 plane. */
export function boxBlur(src: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  if (radius <= 0) return src.slice();
  const tmp = new Float32Array(width * height);
  const out = new Uint8Array(width * height);
  const size = radius * 2 + 1;
  for (let y = 0; y < height; y++) {
    let sum = 0;
    for (let x = -radius; x <= radius; x++) sum += src[y * width + Math.min(width - 1, Math.max(0, x))]!;
    for (let x = 0; x < width; x++) {
      tmp[y * width + x] = sum / size;
      sum += src[y * width + Math.min(width - 1, x + radius + 1)]! - src[y * width + Math.max(0, x - radius)]!;
    }
  }
  for (let x = 0; x < width; x++) {
    let sum = 0;
    for (let y = -radius; y <= radius; y++) sum += tmp[Math.min(height - 1, Math.max(0, y)) * width + x]!;
    for (let y = 0; y < height; y++) {
      out[y * width + x] = Math.round(sum / size);
      sum += tmp[Math.min(height - 1, y + radius + 1) * width + x]! - tmp[Math.max(0, y - radius) * width + x]!;
    }
  }
  return out;
}
