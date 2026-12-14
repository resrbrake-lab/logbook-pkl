import { boxToPixels, type Box } from "./selection";

const CROP_MAX_EDGE = 1568; // larger images get downscaled by the model API anyway
const CROP_MIN_HEIGHT = 96; // tiny crops are upscaled so thin strokes stay readable
const CONTEXT_MAX_EDGE = 1024;
const MAX_PART_BYTES = 1_400_000;

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not encode image"))), "image/jpeg", quality),
  );
}

function drawScaled(
  img: HTMLImageElement,
  src: { sx: number; sy: number; sw: number; sh: number },
  scale: number,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(src.sw * scale));
  canvas.height = Math.max(1, Math.round(src.sh * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available");
  ctx.fillStyle = "#fff"; // JPEG has no alpha: flatten transparency onto white
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, src.sx, src.sy, src.sw, src.sh, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Encode, shrinking quality then size until the part fits the upload limit. */
async function encode(img: HTMLImageElement, src: Parameters<typeof drawScaled>[1], scale: number) {
  for (const [q, k] of [[0.92, 1], [0.8, 1], [0.8, 0.75], [0.7, 0.5]] as const) {
    const canvas = drawScaled(img, src, scale * k);
    const blob = await toBlob(canvas, q);
    if (blob.size <= MAX_PART_BYTES) return { blob, width: canvas.width, height: canvas.height };
  }
  throw new Error("Selection is too large to analyze. Draw a smaller box.");
}

/**
 * Build the multipart body for /api/analyze: a crop of the selection plus a
 * downscaled copy of the whole image for context. Nothing is stored.
 */
export async function buildAnalyzeForm(img: HTMLImageElement, box: Box): Promise<FormData> {
  const { naturalWidth: nw, naturalHeight: nh } = img;
  const px = boxToPixels(box, nw, nh);

  let scale = Math.min(1, CROP_MAX_EDGE / Math.max(px.sw, px.sh));
  if (px.sh * scale < CROP_MIN_HEIGHT) scale = Math.min(4, CROP_MIN_HEIGHT / px.sh);
  const crop = await encode(img, px, scale);

  const ctxScale = Math.min(1, CONTEXT_MAX_EDGE / Math.max(nw, nh));
  const context = await encode(img, { sx: 0, sy: 0, sw: nw, sh: nh }, ctxScale);

  const form = new FormData();
  form.set("crop", crop.blob, "crop.jpg");
  form.set("context", context.blob, "context.jpg");
  form.set(
    "meta",
    JSON.stringify({
      box,
      naturalWidth: nw,
      naturalHeight: nh,
      cropWidth: crop.width,
      cropHeight: crop.height,
    }),
  );
  return form;
}
