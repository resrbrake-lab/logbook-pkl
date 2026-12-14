import { NextResponse } from "next/server";
import { z } from "zod";
import { analyzeSelection } from "@/lib/analysis/analyze";
import { AnalysisParseError } from "@/lib/analysis/schema";
import { getVisionClient } from "@/lib/analysis/server";
import {
  VisionError,
  VisionRateLimitedError,
  VisionRefusedError,
  VisionUnavailableError,
  type ImagePart,
} from "@/lib/analysis/vision";
import { boxSchema } from "@/lib/edit-schema";
import { rateLimit } from "@/lib/rate-limit";
import { sniffImageType } from "@/lib/upload";

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_PART_BYTES = 1_500_000;
const MAX_BODY_BYTES = 3_500_000;

const metaSchema = z.object({
  box: boxSchema,
  naturalWidth: z.number().int().min(1).max(30_000),
  naturalHeight: z.number().int().min(1).max(30_000),
  cropWidth: z.number().int().min(1).max(4_000),
  cropHeight: z.number().int().min(1).max(4_000),
});

const json = (body: unknown, status: number, headers?: Record<string, string>) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

const fail = (status: number, error: string, message: string, headers?: Record<string, string>) =>
  json({ error, message }, status, headers);

async function readImage(value: FormDataEntryValue | null): Promise<ImagePart | null> {
  if (!(value instanceof File) || value.size === 0 || value.size > MAX_PART_BYTES) return null;
  const bytes = new Uint8Array(await value.arrayBuffer());
  const type = sniffImageType(bytes); // trust the bytes, not the declared type
  if (!type) return null;
  return { type, base64: Buffer.from(bytes).toString("base64") };
}

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const rl = rateLimit(`analyze:${ip}`, { limit: 10, windowMs: 60_000 });
  if (!rl.ok) {
    return fail(429, "rate_limited", "Too many font detections. Wait a moment and try again.", {
      "Retry-After": String(rl.retryAfterSec),
    });
  }

  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) return fail(413, "payload_too_large", "The images are too large.");

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail(400, "invalid_request", "Invalid request.");
  }

  let meta;
  try {
    meta = metaSchema.parse(JSON.parse(String(form.get("meta") ?? "")));
  } catch {
    return fail(400, "invalid_request", "Invalid selection data.");
  }
  const [crop, context] = await Promise.all([readImage(form.get("crop")), readImage(form.get("context"))]);
  if (!crop || !context) return fail(400, "invalid_image", "Send valid PNG, JPG or WebP images under 1.5 MB.");

  try {
    const result = await analyzeSelection(getVisionClient(), { crop, context, meta });
    return json(result, 200);
  } catch (err) {
    if (err instanceof VisionUnavailableError) return fail(503, "analysis_unavailable", err.message);
    if (err instanceof VisionRateLimitedError) return fail(503, "busy", err.message, { "Retry-After": "10" });
    if (err instanceof VisionRefusedError) return fail(422, "refused", err.message);
    if (err instanceof AnalysisParseError) return fail(502, "bad_analysis", "Could not read the analysis. Try again.");
    if (err instanceof VisionError) return fail(502, "analysis_failed", err.message);
    return fail(500, "internal", "Something went wrong.");
  }
}
