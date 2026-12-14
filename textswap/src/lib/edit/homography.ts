import { createRaster, type Pt, type Raster } from "./raster";

/** 3x3 matrix, row-major: [a b c; d e f; g h 1]. */
export type Mat3 = [number, number, number, number, number, number, number, number, number];

/**
 * Homography mapping 4 source points to 4 destination points (h33 = 1).
 * Returns null for degenerate input (e.g. three collinear points).
 */
export function solveHomography(src: Pt[], dst: Pt[]): Mat3 | null {
  if (src.length !== 4 || dst.length !== 4) return null;
  // 8 equations, 8 unknowns: A h = b
  const A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i]!;
    const { x: u, y: v } = dst[i]!;
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  // Gaussian elimination with partial pivoting on the augmented matrix.
  for (let col = 0; col < 8; col++) {
    let pivot = col;
    for (let r = col + 1; r < 8; r++) if (Math.abs(A[r]![col]!) > Math.abs(A[pivot]![col]!)) pivot = r;
    if (Math.abs(A[pivot]![col]!) < 1e-10) return null;
    [A[col], A[pivot]] = [A[pivot]!, A[col]!];
    for (let r = col + 1; r < 8; r++) {
      const f = A[r]![col]! / A[col]![col]!;
      for (let c = col; c < 9; c++) A[r]![c]! -= f * A[col]![c]!;
    }
  }
  const h = new Array<number>(8).fill(0);
  for (let r = 7; r >= 0; r--) {
    let s = A[r]![8]!;
    for (let c = r + 1; c < 8; c++) s -= A[r]![c]! * h[c]!;
    h[r] = s / A[r]![r]!;
  }
  return [h[0]!, h[1]!, h[2]!, h[3]!, h[4]!, h[5]!, h[6]!, h[7]!, 1];
}

export function applyHomography(H: Mat3, p: Pt): Pt {
  const w = H[6] * p.x + H[7] * p.y + H[8];
  return { x: (H[0] * p.x + H[1] * p.y + H[2]) / w, y: (H[3] * p.x + H[4] * p.y + H[5]) / w };
}

export function invertHomography(H: Mat3): Mat3 | null {
  const [a, b, c, d, e, f, g, h, i] = H;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-12) return null;
  const inv = 1 / det;
  return [
    A * inv,
    -(b * i - c * h) * inv,
    (b * f - c * e) * inv,
    B * inv,
    (a * i - c * g) * inv,
    -(a * f - c * d) * inv,
    C * inv,
    -(a * h - b * g) * inv,
    (a * e - b * d) * inv,
  ];
}

/**
 * Warp `src` into a `dstW x dstH` raster. `H` maps source pixel coordinates to
 * destination coordinates. Sampling is bilinear on premultiplied alpha; pixels
 * that fall outside the source stay transparent.
 */
export function warpRaster(src: Raster, H: Mat3, dstW: number, dstH: number): Raster {
  const inv = invertHomography(H);
  const out = createRaster(dstW, dstH);
  if (!inv) return out;
  const s = src.data;
  const sw = src.width;
  const sh = src.height;

  for (let y = 0; y < dstH; y++) {
    for (let x = 0; x < dstW; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const w = inv[6] * px + inv[7] * py + inv[8];
      if (Math.abs(w) < 1e-12) continue;
      const u = (inv[0] * px + inv[1] * py + inv[2]) / w - 0.5;
      const v = (inv[3] * px + inv[4] * py + inv[5]) / w - 0.5;
      if (u < -1 || v < -1 || u > sw || v > sh) continue;

      const x0 = Math.floor(u);
      const y0 = Math.floor(v);
      const fx = u - x0;
      const fy = v - y0;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const sx = x0 + dx;
          const sy = y0 + dy;
          if (sx < 0 || sy < 0 || sx >= sw || sy >= sh) continue; // transparent outside
          const wt = (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy);
          const i = (sy * sw + sx) * 4;
          const al = (s[i + 3]! / 255) * wt;
          r += s[i]! * al;
          g += s[i + 1]! * al;
          b += s[i + 2]! * al;
          a += al;
        }
      }
      if (a <= 0) continue;
      const o = (y * dstW + x) * 4;
      out.data[o] = Math.round(r / a);
      out.data[o + 1] = Math.round(g / a);
      out.data[o + 2] = Math.round(b / a);
      out.data[o + 3] = Math.round(a * 255);
    }
  }
  return out;
}
