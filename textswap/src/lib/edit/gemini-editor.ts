import sharp from "sharp";
import type { ImageEditor } from "./editors";
import type { Raster } from "./raster";

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";
const MAX_EDGE = 1024;

export class GeminiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GeminiError";
  }
}

type Part = { text?: string; inlineData?: { mimeType?: string; data?: string }; inline_data?: { mime_type?: string; data?: string } };
type GeminiResponse = {
  candidates?: { content?: { parts?: Part[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  error?: { message?: string };
};

/** Pull the first returned image out of a generateContent response, or throw a clear error. */
export function extractImage(res: GeminiResponse): Buffer {
  if (res.promptFeedback?.blockReason) throw new GeminiError(`Blocked by the image model (${res.promptFeedback.blockReason})`);
  const cand = res.candidates?.[0];
  for (const p of cand?.content?.parts ?? []) {
    const data = p.inlineData?.data ?? p.inline_data?.data;
    if (data) return Buffer.from(data, "base64");
  }
  throw new GeminiError(`The image model returned no image${cand?.finishReason ? ` (${cand.finishReason})` : ""}`);
}

/** Longest edge capped at MAX_EDGE, aspect kept, never upscaled past 2x for tiny windows. */
export function planSize(w: number, h: number): { w: number; h: number } {
  const k = Math.min(MAX_EDGE / Math.max(w, h), 2);
  return { w: Math.max(8, Math.round(w * k)), h: Math.max(8, Math.round(h * k)) };
}

const maskNote =
  "The second image is a mask of the same size. White = the only area you may change. Black = must stay exactly as in the first image.";

const ERASE_PROMPT =
  `Edit the first image. ${maskNote} Remove all lettering, numbers and symbols inside the white area. ` +
  "Rebuild the surface behind it (marble, gradient, paper, fabric or photo texture) so it continues naturally from " +
  "its surroundings with the same color, grain, lighting and perspective. Do not add any text, logo, shape or pattern. " +
  "Return only the edited first image, same framing, no borders.";

const refinePrompt = (lines: string[]) =>
  `Edit the first image. ${maskNote} The white area contains lettering that reads exactly ${JSON.stringify(lines.join(" / "))}. ` +
  "Keep every letter, its shape, position, size and color exactly as drawn. Only blend it into the surface: match the " +
  "lighting, soft shadow, print texture and edge sharpness of the nearby artwork. Do not retype, restyle, move, add or " +
  "remove any character. Return only the edited first image, same framing, no borders.";

async function png(r: Raster, size: { w: number; h: number }, kernel: "lanczos3" | "nearest" = "lanczos3", flatten = true) {
  let p = sharp(Buffer.from(r.data.buffer, r.data.byteOffset, r.data.byteLength), { raw: { width: r.width, height: r.height, channels: 4 } });
  if (flatten) p = p.flatten({ background: "#ffffff" });
  return p.resize(size.w, size.h, { fit: "fill", kernel }).png().toBuffer();
}

export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

/** Image editing through the Gemini API (no native mask: the mask is sent as a second image and enforced again by us). */
export class GeminiEditor implements ImageEditor {
  readonly name = "gemini";
  readonly quality = "ai" as const;

  constructor(
    private readonly apiKey: string,
    private readonly model = process.env.IMAGE_EDIT_MODEL || "gemini-2.5-flash-image",
    private readonly fetchFn: FetchLike = fetch as unknown as FetchLike,
  ) {}

  private async run(window: Raster, mask: Uint8Array, prompt: string): Promise<Raster> {
    const size = planSize(window.width, window.height);
    const m = new Uint8Array(window.width * window.height * 4);
    for (let i = 0; i < mask.length; i++) {
      const v = mask[i] ? 255 : 0;
      m[i * 4] = m[i * 4 + 1] = m[i * 4 + 2] = v;
      m[i * 4 + 3] = 255;
    }
    const [img, maskPng] = await Promise.all([
      png(window, size),
      png({ width: window.width, height: window.height, data: m }, size, "nearest", false),
    ]);

    const body = JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [
            { text: prompt },
            { inline_data: { mime_type: "image/png", data: img.toString("base64") } },
            { inline_data: { mime_type: "image/png", data: maskPng.toString("base64") } },
          ],
        },
      ],
      generationConfig: { responseModalities: ["IMAGE"] },
    });

    const res = await this.fetchFn(`${ENDPOINT}/${encodeURIComponent(this.model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": this.apiKey },
      body,
      signal: AbortSignal.timeout(120_000),
    });
    const json = (await res.json().catch(() => ({}))) as GeminiResponse;
    if (!res.ok) throw new GeminiError(`Gemini request failed (${res.status}): ${json.error?.message ?? "unknown error"}`);

    const out = extractImage(json);
    const { data, info } = await sharp(out).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    // The model may return a slightly different canvas. A big aspect change would distort the text.
    const drift = Math.abs(info.width / info.height / (window.width / window.height) - 1);
    if (drift > 0.08) throw new GeminiError("The image model changed the framing");
    const resized = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
      .resize(window.width, window.height, { fit: "fill", kernel: "lanczos3" })
      .raw()
      .toBuffer();
    return { width: window.width, height: window.height, data: new Uint8Array(resized.buffer, resized.byteOffset, resized.byteLength) };
  }

  erase({ window, mask }: { window: Raster; mask: Uint8Array }) {
    return this.run(window, mask, ERASE_PROMPT);
  }

  refine({ window, mask, lines }: { window: Raster; mask: Uint8Array; lines: string[]; attempt?: number }) {
    return this.run(window, mask, refinePrompt(lines));
  }
}
