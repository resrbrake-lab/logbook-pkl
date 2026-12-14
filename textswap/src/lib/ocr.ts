import type { Worker } from "tesseract.js";
import { boxToPixels, type Box } from "./selection";

/** Below this mean-confidence (0..100) we show nothing rather than garbage. */
export const MIN_CONFIDENCE = 35;

export type OcrResult = { text: string; confidence: number };

/** Tesseract reads dark-on-light best; flip light-on-dark crops. */
export const shouldInvert = (meanLuma: number) => meanLuma < 128;

/**
 * Trim lines, drop empty ones, collapse runs of spaces, and strip border
 * artifacts (a frame line at the box edge is often read as "|" or "_").
 */
export function cleanOcrText(raw: string): string {
  return raw
    .replace(/\r/g, "")
    .split("\n")
    .map((l) =>
      l
        .replace(/[ \t]+/g, " ")
        .replace(/^[\s|_\\/[\]{}~]+(?=\S)/, "")
        .replace(/(?<=\S)[\s|_\\/[\]{}~]+$/, "")
        .trim(),
    )
    .filter(Boolean)
    .join("\n");
}

/** Scale small crops up (text needs ~30px glyphs for good OCR), huge ones down. */
export function ocrScale(cropH: number): number {
  if (cropH <= 0) return 1;
  if (cropH < 100) return Math.min(4, 100 / cropH);
  if (cropH > 1200) return 1200 / cropH;
  return 1;
}

/** Draw the box region to a padded, grayscale, polarity-normalized canvas. */
export function prepareCrop(img: HTMLImageElement, box: Box): HTMLCanvasElement {
  const { sx, sy, sw, sh } = boxToPixels(box, img.naturalWidth, img.naturalHeight);
  const scale = ocrScale(sh);
  const pad = 16;
  const w = Math.max(1, Math.round(sw * scale));
  const h = Math.max(1, Math.round(sh * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w + pad * 2;
  canvas.height = h + pad * 2;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas is not available");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, sx, sy, sw, sh, pad, pad, w, h);

  const data = ctx.getImageData(pad, pad, w, h);
  const px = data.data;
  let sum = 0;
  for (let i = 0; i < px.length; i += 4) {
    const g = 0.299 * px[i]! + 0.587 * px[i + 1]! + 0.114 * px[i + 2]!;
    px[i] = px[i + 1] = px[i + 2] = g;
    sum += g;
  }
  const invert = shouldInvert(sum / (px.length / 4));
  if (invert) {
    for (let i = 0; i < px.length; i += 4) {
      px[i] = px[i + 1] = px[i + 2] = 255 - px[i]!;
    }
  }
  // After normalization the background is light, so pad with white.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.putImageData(data, pad, pad);
  return canvas;
}

let workerPromise: Promise<Worker> | null = null;

function getWorker(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker } = await import("tesseract.js");
      // OEM 1 = LSTM only. All assets are self-hosted under /tesseract.
      const worker = await createWorker("eng", 1, {
        workerPath: "/tesseract/worker.min.js",
        corePath: "/tesseract/core",
        langPath: "/tesseract/lang",
        workerBlobURL: false,
        gzip: true,
      });
      await worker.setParameters({ tessedit_pageseg_mode: "6" as never, preserve_interword_spaces: "1" });
      return worker;
    })().catch((err) => {
      workerPromise = null; // allow a retry on the next box
      throw err;
    });
  }
  return workerPromise;
}

export async function readTextInBox(img: HTMLImageElement, box: Box): Promise<OcrResult> {
  const canvas = prepareCrop(img, box);
  const worker = await getWorker();
  const { data } = await worker.recognize(canvas);
  const text = cleanOcrText(data.text ?? "");
  const confidence = data.confidence ?? 0;
  return confidence >= MIN_CONFIDENCE ? { text, confidence } : { text: "", confidence };
}
