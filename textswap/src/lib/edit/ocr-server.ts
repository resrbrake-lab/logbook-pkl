import sharp from "sharp";
import path from "node:path";
import { createWorker, type Worker } from "tesseract.js";
import { cleanOcrText, ocrScale, shouldInvert } from "@/lib/ocr";
import type { Raster } from "./raster";

/** Reads text from a raster. Injected into the pipeline so tests need no OCR engine. */
export interface OcrEngine {
  read(image: Raster): Promise<string>;
}

let workerPromise: Promise<Worker> | null = null;

function getWorker(): Promise<Worker> {
  workerPromise ??= createWorker("eng", 1, {
    langPath: path.join(process.cwd(), "public", "tesseract", "lang"),
    gzip: true,
    cacheMethod: "none",
  }).catch((err) => {
    workerPromise = null;
    throw err;
  });
  return workerPromise;
}

/** Grayscale, polarity-normalised, upscaled PNG: the same preparation the browser OCR uses. */
export async function prepareForOcr(image: Raster): Promise<Buffer> {
  const { width, height, data } = image;
  let sum = 0;
  let n = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    sum += 0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!;
    n++;
  }
  const invert = shouldInvert(n ? sum / n : 255);
  const scale = ocrScale(height);
  let pipeline = sharp(Buffer.from(data.buffer, data.byteOffset, data.byteLength), { raw: { width, height, channels: 4 } })
    .flatten({ background: "#ffffff" })
    .grayscale();
  if (scale !== 1) pipeline = pipeline.resize(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)), { kernel: "lanczos3" });
  if (invert) pipeline = pipeline.negate();
  return pipeline.extend({ top: 16, bottom: 16, left: 16, right: 16, background: "#ffffff" }).png().toBuffer();
}

export const tesseractOcr: OcrEngine = {
  async read(image) {
    const worker = await getWorker();
    const png = await prepareForOcr(image);
    const { data } = await worker.recognize(png);
    return cleanOcrText(data.text);
  },
};
