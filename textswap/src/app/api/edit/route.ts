import { NextResponse } from "next/server";
import { editCost, withCredits } from "@/lib/credits";
import { editRequestSchema } from "@/lib/edit-schema";
import { ensureFont } from "@/lib/edit/fonts-server";
import { tesseractOcr } from "@/lib/edit/ocr-server";
import { runEdit, type SelectionJob } from "@/lib/edit/pipeline";
import { detectStyle, getEngine, getLedger } from "@/lib/edit/server";
import { AnalysisParseError } from "@/lib/analysis/schema";
import { VisionError, VisionRateLimitedError, VisionRefusedError, VisionUnavailableError } from "@/lib/analysis/vision";
import { rateLimit } from "@/lib/rate-limit";
import { MAX_BYTES, sniffImageType } from "@/lib/upload";

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_BODY_BYTES = MAX_BYTES.paid + 256 * 1024;

const json = (body: unknown, status: number, headers?: Record<string, string>) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
const fail = (status: number, error: string, message: string, extra: Record<string, unknown> = {}, headers?: Record<string, string>) =>
  json({ error, message, ...extra }, status, headers);

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const rl = rateLimit(`edit:${ip}`, { limit: 6, windowMs: 60_000 });
  if (!rl.ok) {
    return fail(429, "rate_limited", "Too many edits. Wait a moment and try again.", {}, { "Retry-After": String(rl.retryAfterSec) });
  }

  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) return fail(413, "payload_too_large", "The image is too large.");

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail(400, "invalid_request", "Invalid request.");
  }

  const file = form.get("image");
  if (!(file instanceof File) || file.size === 0) return fail(400, "invalid_image", "Send the image to edit.");
  // Stage 6 raises this to the paid limit for paying users.
  if (file.size > MAX_BYTES.free) return fail(413, "too_large", `Images must be ${MAX_BYTES.free / (1024 * 1024)} MB or smaller.`);
  const bytes = Buffer.from(await file.arrayBuffer());
  if (!sniffImageType(bytes)) return fail(400, "invalid_image", "Use a PNG, JPG or WebP image.");

  let request;
  try {
    request = editRequestSchema.parse(JSON.parse(String(form.get("request") ?? "")));
  } catch {
    return fail(400, "invalid_request", "Invalid edit request.");
  }
  if (request.mode === "instruction") {
    return fail(501, "instruction_mode_unavailable", "Describing the edit in words is not available yet. Draw a box around the text instead.");
  }

  let engine;
  try {
    engine = getEngine();
  } catch {
    return fail(503, "edit_unavailable", "Editing is not configured on this server.");
  }

  // Detect any selection the client did not analyze. This costs a vision call, not credits.
  let jobs: SelectionJob[];
  try {
    jobs = await Promise.all(
      request.selections.map(async (s) => ({
        box: s.box,
        replaceWith: s.replaceWith,
        style: s.style ?? (await detectStyle(bytes, s.box, s.font)),
      })),
    );
  } catch (err) {
    if (err instanceof VisionUnavailableError) return fail(503, "analysis_unavailable", err.message);
    if (err instanceof VisionRateLimitedError) return fail(503, "busy", err.message, {}, { "Retry-After": "10" });
    if (err instanceof VisionRefusedError) return fail(422, "refused", err.message);
    if (err instanceof AnalysisParseError) return fail(502, "bad_analysis", "Could not read the lettering. Try again.");
    if (err instanceof VisionError) return fail(502, "analysis_failed", err.message);
    console.error("[edit] detection failed:", err instanceof Error ? err.message : err);
    return fail(500, "internal", "Something went wrong. You were not charged.");
  }

  const userId = `anon:${ip}`; // Stage 6 replaces this with the signed-in user
  const ledger = getLedger();
  const cost = editCost("original");

  try {
    const outcome = await withCredits(ledger, userId, cost, () =>
      runEdit(bytes, jobs, { editor: engine.editor, ocr: tesseractOcr, loadFont: ensureFont }, { refine: engine.refine, maxRetries: 2 }),
    );
    if ("insufficient" in outcome) {
      return fail(402, "insufficient_credits", "Not enough credits for this edit.", { balance: outcome.balance, cost });
    }
    const { result, charged } = outcome;
    const balance = await ledger.balance(userId);
    if (!result.ok) {
      const status = result.code === "collision" || result.code === "verification_failed" ? 422 : result.code === "engine_error" ? 502 : 500;
      return fail(status, result.code, result.message, { suggestions: result.suggestions, credits: { charged: 0, balance } });
    }
    return json(
      {
        png: result.png.toString("base64"),
        width: result.width,
        height: result.height,
        selections: result.selections,
        warnings: result.warnings,
        engine: result.engine,
        credits: { charged, balance },
      },
      200,
    );
  } catch (err) {
    console.error("[edit] failed:", err instanceof Error ? err.message : err);
    return fail(500, "internal", "Something went wrong. You were not charged.");
  }
}
