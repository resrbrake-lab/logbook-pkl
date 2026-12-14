import { cloneRaster, type Raster } from "./raster";

/** Small deterministic PRNG so results are reproducible. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gauss(rand: () => number) {
  return Math.sqrt(-2 * Math.log(Math.max(1e-9, rand()))) * Math.cos(2 * Math.PI * rand());
}

type Level = { w: number; h: number; c: Float32Array; wt: Float32Array };

/**
 * Fill the masked pixels (mask 255) from their surroundings with push-pull
 * interpolation: smooth, fast, no model. Good for flat colors and gradients;
 * it cannot invent texture, so a little matching grain is added.
 *
 * Every level stores premultiplied color `c` (color * weight) and `wt` (0..1).
 */
export function pushPullInpaint(img: Raster, mask: Uint8Array, seed = 1): Raster {
  const { width: w0, height: h0 } = img;
  const base: Level = { w: w0, h: h0, c: new Float32Array(w0 * h0 * 3), wt: new Float32Array(w0 * h0) };
  for (let i = 0; i < w0 * h0; i++) {
    const known = mask[i] ? 0 : 1;
    base.wt[i] = known;
    for (let c = 0; c < 3; c++) base.c[i * 3 + c] = img.data[i * 4 + c]! * known;
  }

  // Pull: average 2x2 blocks (premultiplied color and weight) down to 1x1.
  const levels: Level[] = [base];
  for (let l = base; l.w > 1 || l.h > 1; ) {
    const nw = Math.max(1, Math.ceil(l.w / 2));
    const nh = Math.max(1, Math.ceil(l.h / 2));
    const n: Level = { w: nw, h: nh, c: new Float32Array(nw * nh * 3), wt: new Float32Array(nw * nh) };
    for (let y = 0; y < nh; y++) {
      for (let x = 0; x < nw; x++) {
        let count = 0;
        let sw = 0;
        const sc = [0, 0, 0];
        for (let dy = 0; dy < 2; dy++) {
          for (let dx = 0; dx < 2; dx++) {
            const sx = x * 2 + dx;
            const sy = y * 2 + dy;
            if (sx >= l.w || sy >= l.h) continue;
            count++;
            const i = sy * l.w + sx;
            sw += l.wt[i]!;
            for (let c = 0; c < 3; c++) sc[c]! += l.c[i * 3 + c]!;
          }
        }
        const o = y * nw + x;
        n.wt[o] = sw / count;
        for (let c = 0; c < 3; c++) n.c[o * 3 + c] = sc[c]! / count;
      }
    }
    levels.push(n);
    l = n;
  }

  // Push: filled[l] = c[l] + (1 - wt[l]) * upsample(filled[l + 1]).
  const top = levels[levels.length - 1]!;
  let filled = new Float32Array(top.w * top.h * 3);
  for (let i = 0; i < top.w * top.h; i++) {
    for (let c = 0; c < 3; c++) filled[i * 3 + c] = top.wt[i]! > 0 ? top.c[i * 3 + c]! / top.wt[i]! : 128;
  }
  for (let li = levels.length - 2; li >= 0; li--) {
    const fine = levels[li]!;
    const coarse = levels[li + 1]!;
    const next = new Float32Array(fine.w * fine.h * 3);
    for (let y = 0; y < fine.h; y++) {
      for (let x = 0; x < fine.w; x++) {
        const i = y * fine.w + x;
        const u = Math.min(coarse.w - 1, Math.max(0, (x + 0.5) / 2 - 0.5));
        const v = Math.min(coarse.h - 1, Math.max(0, (y + 0.5) / 2 - 0.5));
        const x0 = Math.floor(u);
        const y0 = Math.floor(v);
        const x1 = Math.min(coarse.w - 1, x0 + 1);
        const y1 = Math.min(coarse.h - 1, y0 + 1);
        const fx = u - x0;
        const fy = v - y0;
        const gap = 1 - fine.wt[i]!;
        for (let c = 0; c < 3; c++) {
          const up =
            filled[(y0 * coarse.w + x0) * 3 + c]! * (1 - fx) * (1 - fy) +
            filled[(y0 * coarse.w + x1) * 3 + c]! * fx * (1 - fy) +
            filled[(y1 * coarse.w + x0) * 3 + c]! * (1 - fx) * fy +
            filled[(y1 * coarse.w + x1) * 3 + c]! * fx * fy;
          next[i * 3 + c] = fine.c[i * 3 + c]! + gap * up;
        }
      }
    }
    filled = next;
  }

  // Estimate local grain from known pixels next to the hole and add it back.
  const out = cloneRaster(img);
  const rand = mulberry32(seed);
  let sumSq = 0;
  let n = 0;
  for (let y = 1; y < h0 - 1; y++) {
    for (let x = 1; x < w0 - 1; x++) {
      const i = y * w0 + x;
      if (mask[i]) continue;
      if (!(mask[i - 1] || mask[i + 1] || mask[i - w0] || mask[i + w0])) continue;
      const lum = (j: number) => 0.299 * img.data[j * 4]! + 0.587 * img.data[j * 4 + 1]! + 0.114 * img.data[j * 4 + 2]!;
      const d = lum(i) - (lum(i - 1) + lum(i + 1) + lum(i - w0) + lum(i + w0)) / 4;
      sumSq += d * d;
      n++;
    }
  }
  const grain = Math.min(6, n > 0 ? Math.sqrt(sumSq / n) : 0);
  for (let i = 0; i < w0 * h0; i++) {
    if (!mask[i]) continue;
    const g = grain * gauss(rand);
    for (let c = 0; c < 3; c++) out.data[i * 4 + c] = Math.max(0, Math.min(255, Math.round(filled[i * 3 + c]! + g)));
    out.data[i * 4 + 3] = 255;
  }
  return out;
}
