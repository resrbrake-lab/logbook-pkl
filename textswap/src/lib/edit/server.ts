import OpenAI from "openai";
import sharp, { type Sharp } from "sharp";
import { analyzeSelection } from "@/lib/analysis/analyze";
import { getVisionClient } from "@/lib/analysis/server";
import type { ImagePart } from "@/lib/analysis/vision";
import { MemoryLedger, type CreditLedger } from "@/lib/credits";
import type { FontChoice } from "@/lib/fonts/types";
import type { Box } from "@/lib/selection";
import { LocalEditor, type ImageEditor } from "./editors";
import { GeminiEditor } from "./gemini-editor";
import { OpenAiEditor } from "./openai-editor";
import { toEditStyle, type EditStyle } from "./style";

type Globals = { __textswapLedger?: CreditLedger; __textswapEditor?: ImageEditor };
const g = globalThis as unknown as Globals;

/** Dev-only in-memory ledger until Stage 6 (Supabase). Survives hot reloads via globalThis. */
export function getLedger(): CreditLedger {
  g.__textswapLedger ??= new MemoryLedger(Number(process.env.DEV_CREDITS) || 100);
  return g.__textswapLedger;
}

export type EngineChoice = { editor: ImageEditor; refine: boolean };

/**
 * `EDIT_ENGINE=gemini|openai|local`. Default: gemini when GEMINI_API_KEY is set,
 * else openai when OPENAI_API_KEY is set, else local.
 * `EDIT_REFINE=0` turns the AI polish pass off (the model then only rebuilds the background).
 */
export function getEngine(): EngineChoice {
  const want = (process.env.EDIT_ENGINE || "").toLowerCase();
  const gemini = process.env.GEMINI_API_KEY;
  const openai = process.env.OPENAI_API_KEY;
  const refine = process.env.EDIT_REFINE !== "0";
  if (want === "gemini" && !gemini) throw new Error("EDIT_ENGINE=gemini needs GEMINI_API_KEY");
  if (want === "openai" && !openai) throw new Error("EDIT_ENGINE=openai needs OPENAI_API_KEY");

  if (gemini && (want === "gemini" || !want)) {
    g.__textswapEditor ??= new GeminiEditor(gemini);
    return { editor: g.__textswapEditor, refine };
  }
  if (openai && (want === "openai" || !want)) {
    g.__textswapEditor ??= new OpenAiEditor(new OpenAI({ apiKey: openai, timeout: 120_000, maxRetries: 1 }).images);
    return { editor: g.__textswapEditor, refine };
  }
  return { editor: new LocalEditor(), refine: false };
}

async function jpegPart(img: Sharp): Promise<{ part: ImagePart; width: number; height: number }> {
  const { data, info } = await img.jpeg({ quality: 88 }).toBuffer({ resolveWithObject: true });
  return { part: { type: "image/jpeg", base64: data.toString("base64") }, width: info.width, height: info.height };
}

/** Server-side font detection for a selection the client did not analyze. */
export async function detectStyle(image: Buffer, box: Box, override?: FontChoice | null): Promise<EditStyle> {
  const base = sharp(image, { limitInputPixels: 40_000_000 }).rotate();
  const meta = await base.clone().metadata();
  const naturalWidth = meta.width ?? 0;
  const naturalHeight = meta.height ?? 0;
  if (!naturalWidth || !naturalHeight) throw new Error("Unreadable image");

  const left = Math.max(0, Math.floor((box.x / 100) * naturalWidth));
  const top = Math.max(0, Math.floor((box.y / 100) * naturalHeight));
  const width = Math.max(1, Math.min(naturalWidth - left, Math.round((box.w / 100) * naturalWidth)));
  const height = Math.max(1, Math.min(naturalHeight - top, Math.round((box.h / 100) * naturalHeight)));

  const scale = height < 96 ? Math.min(4, 96 / height) : 1;
  let crop = base.clone().extract({ left, top, width, height }).flatten({ background: "#ffffff" });
  crop = crop.resize({ width: Math.min(1568, Math.round(width * scale)), withoutEnlargement: false, fit: "inside" });
  const [c, ctx] = await Promise.all([
    jpegPart(crop),
    jpegPart(base.clone().flatten({ background: "#ffffff" }).resize({ width: 1024, height: 1024, fit: "inside", withoutEnlargement: true })),
  ]);

  const result = await analyzeSelection(getVisionClient(), {
    crop: c.part,
    context: ctx.part,
    meta: { box, cropWidth: c.width, cropHeight: c.height, naturalWidth, naturalHeight },
  });
  return toEditStyle(result, override);
}
