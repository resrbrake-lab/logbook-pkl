import { boxBlur } from "./mask";
import { cloneRaster, type Raster } from "./raster";

/**
 * Blend `patch` over `base`, but only inside `mask` (255 = editable).
 * Pixels outside the mask are returned byte-for-byte unchanged. Inside, the
 * weight ramps down near the mask edge (`feather` px) so the seam disappears.
 */
export function blendWithinMask(base: Raster, patch: Raster, mask: Uint8Array, feather = 2): Raster {
  if (base.width !== patch.width || base.height !== patch.height) throw new Error("Size mismatch");
  const soft = boxBlur(mask, base.width, base.height, feather);
  const out = cloneRaster(base);
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue; // outside: untouched
    const w = soft[i]! / 255;
    if (w <= 0) continue;
    const o = i * 4;
    for (let c = 0; c < 3; c++) out.data[o + c] = Math.round(base.data[o + c]! * (1 - w) + patch.data[o + c]! * w);
  }
  return out;
}

/** Alpha-composite a straight-alpha overlay (e.g. text) onto an opaque base, inside `mask`. */
export function overlayWithinMask(base: Raster, overlay: Raster, mask: Uint8Array): Raster {
  if (base.width !== overlay.width || base.height !== overlay.height) throw new Error("Size mismatch");
  const out = cloneRaster(base);
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const o = i * 4;
    const a = overlay.data[o + 3]! / 255;
    if (a <= 0) continue;
    for (let c = 0; c < 3; c++) out.data[o + c] = Math.round(base.data[o + c]! * (1 - a) + overlay.data[o + c]! * a);
  }
  return out;
}

/** True if every pixel outside `mask` is identical in `a` and `b`. */
export function identicalOutsideMask(a: Raster, b: Raster, mask: Uint8Array): boolean {
  if (a.data.length !== b.data.length) return false;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i]) continue;
    const o = i * 4;
    if (a.data[o] !== b.data[o] || a.data[o + 1] !== b.data[o + 1] || a.data[o + 2] !== b.data[o + 2] || a.data[o + 3] !== b.data[o + 3]) {
      return false;
    }
  }
  return true;
}
