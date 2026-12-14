import type { Mat3 } from "./homography";
import { solveHomography } from "./homography";
import type { Pt, Rect } from "./raster";

export type Quad4 = [Pt, Pt, Pt, Pt]; // TL, TR, BR, BL

const len = (a: Pt, b: Pt) => Math.hypot(b.x - a.x, b.y - a.y);

/** Width and height of the flat plane a quad represents (mean of opposite edges). */
export function planeSize(q: Quad4): { w: number; h: number } {
  return { w: (len(q[0], q[1]) + len(q[3], q[2])) / 2, h: (len(q[0], q[3]) + len(q[1], q[2])) / 2 };
}

/** Grow/shrink a quad along its own left/right edges so its height becomes `newH`, keeping the center. */
export function resizeQuadHeight(q: Quad4, newH: number): Quad4 {
  const { h } = planeSize(q);
  if (h < 1e-6) return q;
  const k = (newH / h - 1) / 2;
  const up = (top: Pt, bottom: Pt): [Pt, Pt] => {
    const dx = bottom.x - top.x;
    const dy = bottom.y - top.y;
    return [
      { x: top.x - dx * k, y: top.y - dy * k },
      { x: bottom.x + dx * k, y: bottom.y + dy * k },
    ];
  };
  const [tl, bl] = up(q[0], q[3]);
  const [tr, br] = up(q[1], q[2]);
  return [tl, tr, br, bl];
}

/** A quad whose top edge sits `dx`,`dy` from the original and that spans [x, x+w] horizontally (axis-aligned case). */
export const rectQuad = (x: number, y: number, w: number, h: number): Quad4 => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];

/** Plane (0,0,w,h) -> image coordinates of `quad`, optionally shifted by -offset (to window space) and scaled up by `ss`. */
export function planeToImage(quad: Quad4, planeW: number, planeH: number, offset: Pt = { x: 0, y: 0 }, ss = 1): Mat3 | null {
  const src: Pt[] = [
    { x: 0, y: 0 },
    { x: planeW * ss, y: 0 },
    { x: planeW * ss, y: planeH * ss },
    { x: 0, y: planeH * ss },
  ];
  return solveHomography(src, quad.map((p) => ({ x: p.x - offset.x, y: p.y - offset.y })));
}

/** Four plane-space corners of a rect, mapped to image space through `quad`'s plane. */
export function mapRect(H: Mat3, r: Rect, apply: (H: Mat3, p: Pt) => Pt): Pt[] {
  return [
    { x: r.x, y: r.y },
    { x: r.x + r.w, y: r.y },
    { x: r.x + r.w, y: r.y + r.h },
    { x: r.x, y: r.y + r.h },
  ].map((p) => apply(H, p));
}

/** Extend a quad downward along its left/right edges so its height becomes `newH` (top edge stays). */
export function extendQuadDown(q: Quad4, newH: number): Quad4 {
  const { h } = planeSize(q);
  if (h < 1e-6 || newH <= h) return q;
  const k = newH / h;
  const grow = (top: Pt, bottom: Pt): Pt => ({ x: top.x + (bottom.x - top.x) * k, y: top.y + (bottom.y - top.y) * k });
  return [q[0], q[1], grow(q[1], q[2]), grow(q[0], q[3])];
}
