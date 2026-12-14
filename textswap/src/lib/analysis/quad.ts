export type Point = { x: number; y: number };
/** Order: top-left, top-right, bottom-right, bottom-left. */
export type Quad = [Point, Point, Point, Point];

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Sort 4 points into TL, TR, BR, BL (works for rotations under ~45 degrees). */
export function orderQuad(points: Point[]): Quad | null {
  if (points.length !== 4) return null;
  const byY = [...points].sort((a, b) => a.y - b.y);
  const top = byY.slice(0, 2).sort((a, b) => a.x - b.x);
  const bottom = byY.slice(2).sort((a, b) => b.x - a.x);
  return [top[0]!, top[1]!, bottom[0]!, bottom[1]!];
}

export function polygonArea(q: Point[]): number {
  let a = 0;
  for (let i = 0; i < q.length; i++) {
    const p = q[i]!;
    const n = q[(i + 1) % q.length]!;
    a += p.x * n.y - n.x * p.y;
  }
  return Math.abs(a) / 2;
}

export function isConvex(q: Point[]): boolean {
  let sign = 0;
  for (let i = 0; i < q.length; i++) {
    const a = q[i]!;
    const b = q[(i + 1) % q.length]!;
    const c = q[(i + 2) % q.length]!;
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-9) return false;
    const s = Math.sign(cross);
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

/** The axis-aligned quad covering the whole crop (used when the model's quad is unusable). */
export const FULL_QUAD: Quad = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

/** Smallest plausible text area, as a fraction of the crop. */
export const MIN_QUAD_AREA = 0.05;

/**
 * Clean up the model's 4 points: clamp to the crop, order, and reject shapes
 * that cannot be a text plane. Returns null when unusable.
 */
export function sanitizeQuad(points: Point[]): Quad | null {
  if (points.length !== 4) return null;
  if (points.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) return null;
  const clamped = points.map((p) => ({ x: clamp01(p.x), y: clamp01(p.y) }));
  const ordered = orderQuad(clamped);
  if (!ordered) return null;
  if (!isConvex(ordered)) return null;
  if (polygonArea(ordered) < MIN_QUAD_AREA) return null;
  return ordered;
}

export type QuadGeometry = {
  /** Clockwise-positive degrees of the baseline (top edge) from horizontal. */
  rotationDeg: number;
  /** 0 = rectangle-like. Larger means stronger perspective (edge length mismatch). */
  perspective: number;
  hasPerspective: boolean;
  isAxisAligned: boolean;
};

export const PERSPECTIVE_THRESHOLD = 0.06;
export const ROTATION_THRESHOLD_DEG = 1.5;

/** Measure rotation and perspective in real pixel space of the crop. */
export function analyzeQuad(q: Quad, cropW: number, cropH: number): QuadGeometry {
  const px = q.map((p) => ({ x: p.x * cropW, y: p.y * cropH }));
  const [tl, tr, br, bl] = px as [Point, Point, Point, Point];
  const len = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);

  const rotationDeg = (Math.atan2(tr.y - tl.y, tr.x - tl.x) * 180) / Math.PI;
  const topBottom = len(tl, tr) / Math.max(1e-6, len(bl, br));
  const leftRight = len(tl, bl) / Math.max(1e-6, len(tr, br));
  const perspective = Math.max(Math.abs(1 - topBottom), Math.abs(1 - leftRight));

  const hasPerspective = perspective > PERSPECTIVE_THRESHOLD;
  return {
    rotationDeg: Math.round(rotationDeg * 100) / 100,
    perspective: Math.round(perspective * 1000) / 1000,
    hasPerspective,
    isAxisAligned: Math.abs(rotationDeg) < ROTATION_THRESHOLD_DEG && !hasPerspective,
  };
}

/** Map crop-fraction points into percent of the whole image, given the crop's box. */
export function quadToImagePercent(q: Quad, box: { x: number; y: number; w: number; h: number }): Quad {
  return q.map((p) => ({ x: box.x + p.x * box.w, y: box.y + p.y * box.h })) as Quad;
}
