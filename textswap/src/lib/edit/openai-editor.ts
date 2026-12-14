import OpenAI, { toFile } from "openai";
import sharp from "sharp";
import type { ImageEditor } from "./editors";
import type { Raster } from "./raster";
import { createRaster } from "./raster";

export const API_SIZES = [
  { w: 1024, h: 1024 },
  { w: 1536, h: 1024 },
  { w: 1024, h: 1536 },
] as const;

export type ApiFit = { api: { w: number; h: number }; scaled: { w: number; h: number }; pad: { left: number; top: number } };

/**
 * The image API accepts three canvas sizes. Pick the one closest in aspect,
 * scale the window to fit inside it uniformly (text keeps its proportions) and
 * center it. The padding is never used: only mask pixels are copied back.
 */
export function planApiSize(w: number, h: number): ApiFit {
  const aspect = w / h;
  const api = [...API_SIZES].sort(
    (a, b) => Math.abs(Math.log(a.w / a.h / aspect)) - Math.abs(Math.log(b.w / b.h / aspect)),
  )[0]!;
  const k = Math.min(api.w / w, api.h / h);
  const scaled = { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
  return { api: { w: api.w, h: api.h }, scaled, pad: { left: Math.floor((api.w - scaled.w) / 2), top: Math.floor((api.h - scaled.h) / 2) } };
}

export type ImagesClient = Pick<OpenAI["images"], "edit">;

const ERASE_PROMPT =
  "Remove all lettering, numbers and symbols inside the transparent area. Reconstruct the surface behind it " +
  "(marble, gradient, paper, fabric or photo texture) so it continues naturally from its surroundings, with the same " +
  "color, grain, lighting and perspective. Do not add any text, logo, shape or pattern. Do not change anything outside the transparent area.";

const refinePrompt = (lines: string[]) =>
  `The transparent area contains lettering that reads exactly: ${JSON.stringify(lines.join(" / "))}. ` +
  "Keep every letter, its shape, position, size and color exactly as drawn. Only blend it into the surface: match " +
  "the lighting, soft shadow, print texture and edge sharpness of the nearby artwork. Do not retype, restyle, move, " +
  "add or remove any character. Do not change anything outside the transparent area.";

async function rasterToPng(r: Raster): Promise<Buffer> {
  return sharp(Buffer.from(r.data.buffer, r.data.byteOffset, r.data.byteLength), { raw: { width: r.width, height: r.height, channels: 4 } })
    .png()
    .toBuffer();
}

/** Real inpainting through the OpenAI image-edit endpoint. Needs OPENAI_API_KEY. */
export class OpenAiEditor implements ImageEditor {
  readonly name = "openai";
  readonly quality = "ai" as const;

  constructor(
    private readonly client: ImagesClient,
    private readonly model = process.env.IMAGE_EDIT_MODEL || "gpt-image-2",
  ) {}

  private async run(window: Raster, mask: Uint8Array, prompt: string): Promise<Raster> {
    const fit = planApiSize(window.width, window.height);

    // Image: scaled window, edge-replicated into the API canvas.
    const imageBuf = await sharp(await rasterToPng(window))
      .flatten({ background: "#ffffff" })
      .resize(fit.scaled.w, fit.scaled.h, { fit: "fill", kernel: "lanczos3" })
      .extend({
        top: fit.pad.top,
        left: fit.pad.left,
        bottom: fit.api.h - fit.scaled.h - fit.pad.top,
        right: fit.api.w - fit.scaled.w - fit.pad.left,
        extendWith: "copy",
      })
      .png()
      .toBuffer();

    // Mask: alpha 0 where the model may edit, opaque everywhere else (padding included).
    const m = createRaster(window.width, window.height, 255);
    for (let i = 0; i < mask.length; i++) if (mask[i]) m.data[i * 4 + 3] = 0;
    const maskBuf = await sharp(await rasterToPng(m))
      .resize(fit.scaled.w, fit.scaled.h, { fit: "fill", kernel: "nearest" })
      .extend({
        top: fit.pad.top,
        left: fit.pad.left,
        bottom: fit.api.h - fit.scaled.h - fit.pad.top,
        right: fit.api.w - fit.scaled.w - fit.pad.left,
        background: { r: 0, g: 0, b: 0, alpha: 1 },
      })
      .ensureAlpha()
      .png()
      .toBuffer();

    const res = await this.client.edit({
      model: this.model,
      image: await toFile(imageBuf, "image.png", { type: "image/png" }),
      mask: await toFile(maskBuf, "mask.png", { type: "image/png" }),
      prompt,
      size: `${fit.api.w}x${fit.api.h}` as "1024x1024",
      n: 1,
    });
    const b64 = res.data?.[0]?.b64_json;
    if (!b64) throw new Error("The image model returned no image");

    const { data, info } = await sharp(Buffer.from(b64, "base64"))
      .resize(fit.api.w, fit.api.h, { fit: "fill" })
      .extract({ left: fit.pad.left, top: fit.pad.top, width: fit.scaled.w, height: fit.scaled.h })
      .resize(window.width, window.height, { fit: "fill", kernel: "lanczos3" })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    return { width: info.width, height: info.height, data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength) };
  }

  erase({ window, mask }: { window: Raster; mask: Uint8Array }) {
    return this.run(window, mask, ERASE_PROMPT);
  }

  refine({ window, mask, lines }: { window: Raster; mask: Uint8Array; lines: string[]; attempt?: number }) {
    return this.run(window, mask, refinePrompt(lines));
  }
}

export function createOpenAiEditor(): OpenAiEditor {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY is not set");
  return new OpenAiEditor(new OpenAI({ apiKey, timeout: 120_000, maxRetries: 1 }).images);
}
