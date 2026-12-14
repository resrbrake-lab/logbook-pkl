import { createCanvas, type SKRSContext2D } from "@napi-rs/canvas";
import type { Measure } from "./layout";
import { createRaster, type Raster } from "./raster";

/** Letter-spaced width of one line. `ctx.letterSpacing` adds the gap after every glyph, including the last. */
export function makeMeasure(alias: string, letterSpacingEm: number, italicSkew = false): Measure {
  const ctx = createCanvas(8, 8).getContext("2d");
  return (text: string, fontSize: number) => {
    ctx.font = `${fontSize}px "${alias}"`;
    ctx.letterSpacing = `${letterSpacingEm * fontSize}px`;
    const w = ctx.measureText(text).width;
    const trailing = letterSpacingEm * fontSize; // the gap after the last glyph is not visible
    return Math.max(0, w - (text.length ? trailing : 0)) + (italicSkew ? fontSize * 0.1 : 0);
  };
}

export type TextLayerInput = {
  lines: string[];
  alias: string;
  fontSize: number;
  lineHeightPx: number;
  letterSpacingEm: number;
  color: string;
  align: "left" | "center" | "right";
  /** Plane size in px. The layer is exactly this big and transparent where there is no ink. */
  width: number;
  height: number;
  /** Offset of the first line's top from the plane top (from `blockOffsetY`). */
  offsetY: number;
  syntheticItalic: boolean;
  /** Horizontal frame (plane px) the lines are aligned inside. Defaults to the whole plane. */
  frameX?: number;
  frameWidth?: number;
  /** Render at this multiple, then the caller downsamples when warping (cleaner edges). */
  supersample?: number;
};

/**
 * Draw wrapped lines onto a transparent plane. Text is positioned by cap
 * height so a line's visual box (not its font box) fills `lineHeightPx`.
 */
export function renderTextLayer(inp: TextLayerInput): Raster {
  const ss = inp.supersample ?? 1;
  const w = Math.max(1, Math.round(inp.width * ss));
  const h = Math.max(1, Math.round(inp.height * ss));
  const canvas = createCanvas(w, h);
  const ctx: SKRSContext2D = canvas.getContext("2d");
  const fs = inp.fontSize * ss;
  ctx.font = `${fs}px "${inp.alias}"`;
  ctx.letterSpacing = `${inp.letterSpacingEm * fs}px`;
  ctx.fillStyle = inp.color;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";

  const metrics = ctx.measureText("H");
  const capHeight = metrics.actualBoundingBoxAscent || fs * 0.7;

  inp.lines.forEach((line, i) => {
    const trailing = line.length ? inp.letterSpacingEm * fs : 0;
    const lineW = ctx.measureText(line).width - trailing;
    const fx = (inp.frameX ?? 0) * ss;
    const fw = (inp.frameWidth ?? inp.width) * ss;
    const x = fx + (inp.align === "left" ? 0 : inp.align === "right" ? fw - lineW : (fw - lineW) / 2);
    // Center the cap-height band inside this line's slot.
    const slotTop = (inp.offsetY + i * inp.lineHeightPx) * ss;
    const baseline = slotTop + (inp.lineHeightPx * ss - capHeight) / 2 + capHeight;
    ctx.save();
    if (inp.syntheticItalic) {
      // Shear around the baseline so the slant does not shift the text sideways.
      ctx.translate(x, baseline);
      ctx.transform(1, 0, -0.2, 1, 0, 0);
      ctx.fillText(line, 0, 0);
    } else {
      ctx.fillText(line, x, baseline);
    }
    ctx.restore();
  });

  const img = ctx.getImageData(0, 0, w, h);
  const r = createRaster(w, h);
  r.data.set(new Uint8Array(img.data.buffer, img.data.byteOffset, img.data.byteLength));
  return r;
}

/** Cap height of a font as a share of font size, measured from "H". */
export function measureCapRatio(alias: string): number {
  const ctx = createCanvas(8, 8).getContext("2d");
  ctx.font = `100px "${alias}"`;
  return (ctx.measureText("H").actualBoundingBoxAscent || 70) / 100;
}
