import { z } from "zod";
import type { AnalyzeResult } from "@/lib/analysis/analyze";
import { getFont } from "@/lib/fonts/catalog";
import { normalizeChoice } from "@/lib/fonts/match";
import { FONT_CLASSES, type FontChoice } from "@/lib/fonts/types";

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const pct = z.number().min(-5).max(105);
const point = z.object({ x: pct, y: pct });

/** Everything the pipeline needs to reproduce one piece of lettering. Positions are image percent. */
export const editStyleSchema = z.object({
  family: z.string().trim().min(1).max(80).refine((f) => !!getFont(f), "Unknown font family"),
  weight: z.number().int().min(100).max(900),
  italic: z.boolean(),
  category: z.enum(FONT_CLASSES),
  approximate: z.boolean(),
  fontSizePx: z.number().min(4).max(3000),
  lineHeight: z.number().min(0.8).max(2.5),
  letterSpacingEm: z.number().min(-0.2).max(1),
  allCaps: z.boolean(),
  textColor: hex,
  backgroundColor: hex,
  alignment: z.enum(["left", "center", "right"]),
  originalText: z.string().max(400),
  lineCount: z.number().int().min(1).max(8),
  quad: z.tuple([point, point, point, point]),
});
export type EditStyle = z.infer<typeof editStyleSchema>;

/** Detection result (+ optional manual font override) -> the style sent with an edit. */
export function toEditStyle(result: AnalyzeResult, override?: FontChoice | null): EditStyle {
  const { analysis, match } = result;
  const chosen = override ? normalizeChoice(override) : null;
  const entry = getFont(chosen?.family ?? match.family);
  return {
    family: chosen?.family ?? match.family,
    weight: chosen?.weight ?? match.weight,
    italic: chosen?.italic ?? match.italic,
    category: entry?.category ?? match.category,
    approximate: chosen ? false : match.approximate,
    fontSizePx: Math.max(4, result.fontSizePx),
    lineHeight: analysis.lineHeight,
    letterSpacingEm: analysis.letterSpacingEm,
    allCaps: analysis.allCaps,
    textColor: analysis.textColor,
    backgroundColor: analysis.backgroundColor,
    alignment: analysis.alignment,
    originalText: analysis.text,
    lineCount: Math.min(8, Math.max(1, analysis.lineCount)),
    quad: result.geometry.imageQuad,
  };
}
