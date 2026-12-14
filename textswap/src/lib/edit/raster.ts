/** Straight-alpha RGBA, row-major. */
export type Raster = { width: number; height: number; data: Uint8Array };

export type Rect = { x: number; y: number; w: number; h: number };
export type Pt = { x: number; y: number };

export const createRaster = (width: number, height: number, fill = 0): Raster => ({
  width,
  height,
  data: new Uint8Array(width * height * 4).fill(fill),
});

export const cloneRaster = (r: Raster): Raster => ({ width: r.width, height: r.height, data: r.data.slice() });

/** Copy a window out of a raster (the window must lie inside it). */
export function extractRect(src: Raster, rect: Rect): Raster {
  const out = createRaster(rect.w, rect.h);
  for (let y = 0; y < rect.h; y++) {
    const s = ((rect.y + y) * src.width + rect.x) * 4;
    out.data.set(src.data.subarray(s, s + rect.w * 4), y * rect.w * 4);
  }
  return out;
}

/** Write `patch` into `dst` at (x, y). */
export function insertRect(dst: Raster, patch: Raster, x: number, y: number) {
  for (let row = 0; row < patch.height; row++) {
    const s = row * patch.width * 4;
    dst.data.set(patch.data.subarray(s, s + patch.width * 4), ((y + row) * dst.width + x) * 4);
  }
}

export const clampRect = (r: Rect, width: number, height: number): Rect => {
  const x = Math.max(0, Math.floor(r.x));
  const y = Math.max(0, Math.floor(r.y));
  const x2 = Math.min(width, Math.ceil(r.x + r.w));
  const y2 = Math.min(height, Math.ceil(r.y + r.h));
  return { x, y, w: Math.max(0, x2 - x), h: Math.max(0, y2 - y) };
};

export const boundsOf = (pts: Pt[]): Rect => {
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
};

export const unionRect = (a: Rect, b: Rect): Rect => {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};
