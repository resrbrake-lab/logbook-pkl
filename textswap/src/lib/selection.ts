/**
 * Selection boxes. All values are percentages (0..100) of the displayed image,
 * origin top-left, so they stay valid at any screen size.
 */
export type Box = { x: number; y: number; w: number; h: number };
export type Handle = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
export type BoxField = "x" | "y" | "w" | "h";

export const MAX_BOXES = 4;
/** Smallest box edge in percent. */
export const MIN_SIZE = 2;
/** A drag smaller than this (percent) is treated as a click, not a new box. */
export const MIN_DRAW = 1.5;

export const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Number.isFinite(v) ? v : min));

/** Round for display and storage; avoids 33.300000000000004 in inputs. */
export const round2 = (v: number) => Math.round(v * 100) / 100;

export function roundBox(b: Box): Box {
  return { x: round2(b.x), y: round2(b.y), w: round2(b.w), h: round2(b.h) };
}

export function boxFromPoints(ax: number, ay: number, bx: number, by: number): Box {
  const x1 = clamp(Math.min(ax, bx), 0, 100);
  const y1 = clamp(Math.min(ay, by), 0, 100);
  const x2 = clamp(Math.max(ax, bx), 0, 100);
  const y2 = clamp(Math.max(ay, by), 0, 100);
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

export const isDrawable = (b: Box) => b.w >= MIN_DRAW && b.h >= MIN_DRAW;

export function moveBox(b: Box, dx: number, dy: number): Box {
  return {
    x: clamp(b.x + dx, 0, 100 - b.w),
    y: clamp(b.y + dy, 0, 100 - b.h),
    w: b.w,
    h: b.h,
  };
}

export function resizeBox(b: Box, handle: Handle, dx: number, dy: number, min = MIN_SIZE): Box {
  let l = b.x;
  let t = b.y;
  let r = b.x + b.w;
  let btm = b.y + b.h;
  if (handle.includes("w")) l = clamp(l + dx, 0, r - min);
  if (handle.includes("e")) r = clamp(r + dx, l + min, 100);
  if (handle.includes("n")) t = clamp(t + dy, 0, btm - min);
  if (handle.includes("s")) btm = clamp(btm + dy, t + min, 100);
  return { x: l, y: t, w: r - l, h: btm - t };
}

/** Set one field from a numeric input, keeping the box inside the image. */
export function setBoxField(b: Box, field: BoxField, value: number): Box {
  const v = Number.isFinite(value) ? value : 0;
  switch (field) {
    case "x":
      return { ...b, x: clamp(v, 0, 100 - b.w) };
    case "y":
      return { ...b, y: clamp(v, 0, 100 - b.h) };
    case "w":
      return { ...b, w: clamp(v, MIN_SIZE, 100 - b.x) };
    case "h":
      return { ...b, h: clamp(v, MIN_SIZE, 100 - b.y) };
  }
}

/** A default box centered in the image, used by the "+ Add box" button. */
export function defaultBox(index: number): Box {
  const offset = (index % MAX_BOXES) * 4;
  return { x: 25 + offset, y: 40 + offset, w: 50, h: 12 };
}

/** Pixel crop rectangle of a box in the image's natural size. */
export function boxToPixels(b: Box, naturalW: number, naturalH: number) {
  const sx = Math.round((b.x / 100) * naturalW);
  const sy = Math.round((b.y / 100) * naturalH);
  const sw = Math.max(1, Math.round((b.w / 100) * naturalW));
  const sh = Math.max(1, Math.round((b.h / 100) * naturalH));
  return { sx, sy, sw: Math.min(sw, naturalW - sx), sh: Math.min(sh, naturalH - sy) };
}
