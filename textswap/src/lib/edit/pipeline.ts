import sharp from "sharp";
import { analyzeQuad, type Quad } from "@/lib/analysis/quad";
import { getFont } from "@/lib/fonts/catalog";
import type { FontClass } from "@/lib/fonts/types";
import type { Box } from "@/lib/selection";
import { blendWithinMask, identicalOutsideMask, overlayWithinMask } from "./composite";
import type { ImageEditor } from "./editors";
import type { FontRequest } from "./fonts-server";
import { extendQuadDown, mapRect, planeSize, planeToImage, rectQuad, resizeQuadHeight, type Quad4 } from "./geometry";
import { applyHomography, invertHomography, warpRaster } from "./homography";
import { alignOffset, blockOffsetY, fitText, horizontalFrame, type Strategy } from "./layout";
import { rasterizePolygons } from "./mask";
import type { OcrEngine } from "./ocr-server";
import { boundsOf, clampRect, cloneRaster, extractRect, insertRect, type Pt, type Raster, type Rect } from "./raster";
import { edgeMap, measureFreeBelow } from "./regions";
import type { EditStyle } from "./style";
import { makeMeasure, renderTextLayer } from "./text-render";
import { verifyText, type Verification } from "./verify";

export type SelectionJob = { box: Box; replaceWith: string; style: EditStyle };

export type PipelineDeps = {
  editor: ImageEditor;
  ocr: OcrEngine;
  loadFont: (req: FontRequest) => Promise<string>;
};

export type PipelineOptions = {
  /** Ask the image model to polish the composite. Ignored when the editor cannot refine. */
  refine?: boolean;
  /** Extra polish attempts after the first, before falling back to the plain composite. */
  maxRetries?: number;
};

export type SelectionReport = {
  index: number;
  family: string;
  weight: number;
  approximateFont: boolean;
  strategy: Strategy;
  lines: number;
  fontSizePx: number;
  /** Size relative to the detected original (1 = unchanged, >= 0.85 by design). */
  scale: number;
  expandedByPx: number;
  refined: boolean;
  polishAttempts: number;
  verification: Verification & { ocrText: string };
  warnings: string[];
};

export type PipelineSuccess = {
  ok: true;
  png: Buffer;
  width: number;
  height: number;
  selections: SelectionReport[];
  warnings: string[];
  engine: { name: string; quality: "basic" | "ai" };
};

export type PipelineFailure = {
  ok: false;
  code: "collision" | "verification_failed" | "font_unavailable" | "bad_geometry" | "engine_error" | "internal_check_failed";
  message: string;
  /** For `collision`: a shorter text per selection that would fit. */
  suggestions?: { index: number; text: string; needed: number; available: number }[];
};

export type PipelineResult = PipelineSuccess | PipelineFailure;

type Plan = {
  index: number;
  job: SelectionJob;
  alias: string;
  syntheticItalic: boolean;
  text: string;
  lines: string[];
  fontSizePx: number;
  lineHeightPx: number;
  scale: number;
  strategy: Strategy;
  expandBy: number;
  planeW: number;
  planeH: number;
  quad: Quad4;
  offsetY: number;
  frame: { x: number; width: number };
  polygons: Pt[][];
  pad: number;
  window: Rect;
  notes: string[];
};

const MAX_PIXELS = 40_000_000;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export async function decodeImage(input: Buffer): Promise<Raster> {
  const { data, info } = await sharp(input, { limitInputPixels: MAX_PIXELS })
    .rotate()
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength) };
}

export async function encodePng(r: Raster): Promise<Buffer> {
  return sharp(Buffer.from(r.data.buffer, r.data.byteOffset, r.data.byteLength), { raw: { width: r.width, height: r.height, channels: 4 } })
    .png({ compressionLevel: 6 })
    .toBuffer();
}

const toPx = (p: Pt, w: number, h: number): Pt => ({ x: (p.x / 100) * w, y: (p.y / 100) * h });

/** Everything about one selection that can be decided before any pixel is touched. */
async function plan(
  index: number,
  job: SelectionJob,
  jobs: SelectionJob[],
  original: Raster,
  edges: Uint8Array,
  deps: PipelineDeps,
): Promise<Plan | PipelineFailure> {
  const { width: W, height: H } = original;
  const s = job.style;
  const entry = getFont(s.family);
  if (!entry) return { ok: false, code: "font_unavailable", message: `Font "${s.family}" is not available.` };

  let alias: string;
  try {
    alias = await deps.loadFont({ family: s.family, weight: s.weight, italic: s.italic });
  } catch {
    return { ok: false, code: "font_unavailable", message: `Could not load the font "${s.family}". Try again or pick another font.` };
  }
  const syntheticItalic = s.italic && !entry.italic;
  const measure = makeMeasure(alias, s.letterSpacingEm, syntheticItalic);
  const text = s.allCaps ? job.replaceWith.toUpperCase() : job.replaceWith;

  const box: Rect = { x: (job.box.x / 100) * W, y: (job.box.y / 100) * H, w: (job.box.w / 100) * W, h: (job.box.h / 100) * H };
  const q = s.quad.map((p) => toPx(p, W, H)) as Quad4;
  const qSize = planeSize(q);
  if (qSize.w < 2 || qSize.h < 2) return { ok: false, code: "bad_geometry", message: "The selection is too small to edit." };

  // Font size: start from the detected one, then correct it so the old text,
  // rendered in this font, would span the detected width.
  const notes: string[] = [];
  let fs = s.fontSizePx;
  const originalLines = (s.allCaps ? s.originalText.toUpperCase() : s.originalText).split("\n").map((l) => l.trim()).filter(Boolean);
  if (originalLines.length > 0 && originalLines.length === s.lineCount) {
    const widest = Math.max(...originalLines.map((l) => measure(l, 100)));
    if (widest > 0) {
      const calibrated = (qSize.w / widest) * 100;
      const bounded = clamp(calibrated, fs * 0.7, fs * 1.4);
      if (Math.abs(bounded - fs) / fs > 0.02) notes.push(`Font size adjusted from ${Math.round(fs)}px to ${Math.round(bounded)}px to match the original width.`);
      fs = bounded;
    }
  }
  const lh = s.lineHeight;
  const bandH = Math.max(qSize.h, s.lineCount * fs * lh);

  const geo = analyzeQuad(q as unknown as Quad, 1, 1);
  let baseQuad: Quad4;
  let planeW: number;
  let textLeft: number;
  let textRight: number;
  if (geo.isAxisAligned) {
    const b = boundsOf(q);
    const left = Math.min(box.x, b.x);
    const right = Math.max(box.x + box.w, b.x + b.w);
    planeW = right - left;
    const cy = b.y + b.h / 2;
    baseQuad = rectQuad(left, cy - bandH / 2, planeW, bandH);
    textLeft = b.x - left;
    textRight = b.x + b.w - left;
  } else {
    planeW = qSize.w;
    baseQuad = resizeQuadHeight(q, bandH);
    textLeft = 0;
    textRight = planeW;
  }

  const H0 = planeToImage(baseQuad, planeW, bandH);
  if (!H0) return { ok: false, code: "bad_geometry", message: "The text area has an unusable shape." };

  const obstacles = jobs
    .filter((_, i) => i !== index)
    .map((j): Rect => ({ x: (j.box.x / 100) * W, y: (j.box.y / 100) * H, w: (j.box.w / 100) * W, h: (j.box.h / 100) * H }));
  const freeBelow = measureFreeBelow({
    edges, imgW: W, imgH: H, H: H0, planeW, planeH: bandH,
    maxExtra: Math.min(bandH * 4, H * 0.5), step: Math.max(2, Math.round(fs / 6)), obstacles,
  });

  const frame = horizontalFrame(s.alignment, textLeft, textRight, 0, planeW);
  const fit = fitText({ text, measure, width: frame.width, bandHeight: bandH, fontSizePx: fs, lineHeight: lh, freeBelow });
  if (!fit.ok) {
    return {
      ok: false,
      code: "collision",
      message: `Selection ${index + 1}: the new text needs more room than the page has here without covering something else.`,
      suggestions: [{ index, text: fit.suggestion, needed: Math.round(fit.needed), available: Math.round(fit.available) }],
    };
  }
  const L = fit.layout;
  const planeH = bandH + L.expandBy;
  const quad = extendQuadDown(baseQuad, planeH);
  const Hp = planeToImage(quad, planeW, planeH);
  if (!Hp) return { ok: false, code: "bad_geometry", message: "The text area has an unusable shape." };
  const offsetY = blockOffsetY(bandH, L.blockHeight);

  const lineMeasure = (t: string) => measure(t, L.fontSizePx);
  const polygons: Pt[][] = [
    mapRect(Hp, { x: textLeft, y: 0, w: Math.max(1, textRight - textLeft), h: bandH }, applyHomography),
    ...L.lines.map((line, i) => {
      const w = lineMeasure(line);
      return mapRect(Hp, { x: frame.x + alignOffset(s.alignment, frame.width, w), y: offsetY + i * L.lineHeightPx, w: Math.max(1, w), h: L.lineHeightPx }, applyHomography);
    }),
  ];
  const pad = Math.max(3, 0.15 * L.fontSizePx);
  const bb = boundsOf(polygons.flat());
  const margin = Math.max(16, L.fontSizePx);
  const win = clampRect(
    { x: Math.floor(bb.x - margin - pad), y: Math.floor(bb.y - margin - pad), w: Math.ceil(bb.w + 2 * (margin + pad)) + 1, h: Math.ceil(bb.h + 2 * (margin + pad)) + 1 },
    W,
    H,
  );

  return {
    index, job, alias, syntheticItalic, text, lines: L.lines, fontSizePx: L.fontSizePx, lineHeightPx: L.lineHeightPx,
    scale: L.fontSizePx / s.fontSizePx, strategy: L.strategy, expandBy: L.expandBy, planeW, planeH, quad,
    offsetY, frame, polygons, pad, window: win, notes,
  };
}

/** Read the new text back from a result window, un-rotating it first. */
async function readBack(p: Plan, resultWin: Raster, deps: PipelineDeps): Promise<string> {
  const Hw = planeToImage(p.quad, p.planeW, p.planeH, { x: p.window.x, y: p.window.y });
  const inv = Hw && invertHomography(Hw);
  if (!Hw || !inv) return "";
  const flat = warpRaster(resultWin, inv, Math.max(1, Math.ceil(p.planeW)), Math.max(1, Math.ceil(p.planeH)));
  return deps.ocr.read(flat);
}

export async function runEdit(
  input: Buffer,
  jobs: SelectionJob[],
  deps: PipelineDeps,
  opts: PipelineOptions = {},
): Promise<PipelineResult> {
  const original = await decodeImage(input);
  const { width: W, height: H } = original;
  const edges = edgeMap(original);

  // 1) Plan every selection first. A collision stops the whole edit before the image model is called.
  const plans: Plan[] = [];
  const failures: PipelineFailure[] = [];
  for (let i = 0; i < jobs.length; i++) {
    const p = await plan(i, jobs[i]!, jobs, original, edges, deps);
    if ("ok" in p) failures.push(p);
    else plans.push(p);
  }
  if (failures.length) {
    const collisions = failures.filter((f) => f.code === "collision");
    if (collisions.length) {
      return {
        ok: false,
        code: "collision",
        message: collisions.map((c) => c.message).join(" "),
        suggestions: collisions.flatMap((c) => c.suggestions ?? []),
      };
    }
    return failures[0]!;
  }

  // 2) Edit.
  const current = cloneRaster(original);
  const touched = new Uint8Array(W * H);
  const reports: SelectionReport[] = [];
  const canRefine = !!(opts.refine && deps.editor.refine);
  const attempts = 1 + Math.max(0, opts.maxRetries ?? 2);

  try {
    for (const p of plans) {
      const win = p.window;
      const base = extractRect(current, win);
      const mask = rasterizePolygons(win.w, win.h, p.polygons, { offset: { x: win.x, y: win.y }, dilate: p.pad });

      const erased = await deps.editor.erase({ window: base, mask, seed: p.index + 1 });
      const layer = renderTextLayer({
        lines: p.lines, alias: p.alias, fontSize: p.fontSizePx, lineHeightPx: p.lineHeightPx,
        letterSpacingEm: p.job.style.letterSpacingEm, color: p.job.style.textColor, align: p.job.style.alignment,
        width: p.planeW, height: p.planeH, offsetY: p.offsetY, frameX: p.frame.x, frameWidth: p.frame.width,
        syntheticItalic: p.syntheticItalic, supersample: 2,
      });
      const Hss = planeToImage(p.quad, p.planeW, p.planeH, { x: win.x, y: win.y }, 2);
      if (!Hss) return { ok: false, code: "bad_geometry", message: "The text area has an unusable shape." };
      const draft = overlayWithinMask(erased, warpRaster(layer, Hss, win.w, win.h), mask);
      const plainResult = blendWithinMask(base, draft, mask, 2);

      const cls: FontClass = p.job.style.category;
      let chosen = plainResult;
      let refined = false;
      let used = 0;
      let verification: Verification & { ocrText: string } | null = null;
      const warnings = [...p.notes];

      if (canRefine) {
        for (let a = 0; a < attempts; a++) {
          used = a + 1;
          const polished = await deps.editor.refine!({ window: draft, mask, lines: p.lines, attempt: a });
          const candidate = blendWithinMask(base, polished, mask, 2);
          const ocrText = await readBack(p, candidate, deps);
          const v = verifyText(p.job.replaceWith, ocrText, cls);
          if (v.passed) {
            chosen = candidate;
            refined = true;
            verification = { ...v, ocrText };
            break;
          }
        }
        if (!refined) warnings.push("The AI polish changed the wording, so the plain render was kept.");
      }

      if (!verification) {
        const ocrText = await readBack(p, plainResult, deps);
        const v = verifyText(p.job.replaceWith, ocrText, cls);
        if (!v.passed) {
          return {
            ok: false,
            code: "verification_failed",
            message: `Selection ${p.index + 1}: the result could not be verified against the text you asked for ("${p.job.replaceWith}"). No credits were used.`,
          };
        }
        verification = { ...v, ocrText };
      }
      if (verification.advisory) warnings.push("Script lettering can't be checked automatically. Please review it.");
      if (p.job.style.approximate) warnings.push(`Font is approximate: ${p.job.style.family} is the closest match.`);
      if (p.expandBy > 0) warnings.push(`The text area grew ${Math.round(p.expandBy)}px downward into empty space.`);

      insertRect(current, chosen, win.x, win.y);
      for (let y = 0; y < win.h; y++) {
        for (let x = 0; x < win.w; x++) if (mask[y * win.w + x]) touched[(win.y + y) * W + win.x + x] = 255;
      }

      reports.push({
        index: p.index, family: p.job.style.family, weight: p.job.style.weight, approximateFont: p.job.style.approximate,
        strategy: p.strategy, lines: p.lines.length, fontSizePx: Math.round(p.fontSizePx * 10) / 10,
        scale: Math.round(p.scale * 100) / 100, expandedByPx: Math.round(p.expandBy), refined, polishAttempts: used,
        verification, warnings,
      });
    }
  } catch (err) {
    console.error("[edit] engine failure:", err instanceof Error ? err.message : err);
    return { ok: false, code: "engine_error", message: "The image engine failed. No credits were used." };
  }

  // 3) Guarantee: nothing outside the edited area changed.
  if (!identicalOutsideMask(original, current, touched)) {
    return { ok: false, code: "internal_check_failed", message: "Safety check failed. No credits were used." };
  }

  return {
    ok: true,
    png: await encodePng(current),
    width: W,
    height: H,
    selections: reports,
    warnings: reports.flatMap((r) => r.warnings.map((w) => `Selection ${r.index + 1}: ${w}`)),
    engine: { name: deps.editor.name, quality: deps.editor.quality },
  };
}
