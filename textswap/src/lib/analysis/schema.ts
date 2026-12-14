import { z } from "zod";
import { FONT_CLASSES, STYLE_TAGS, type FontClass, type StyleTag } from "@/lib/fonts/types";
import { FULL_QUAD, sanitizeQuad, type Quad } from "./quad";

/**
 * What the vision model is asked to return (snake_case, plain types).
 * Descriptions are sent to the model as part of the JSON schema.
 */
export const wireSchema = z.object({
  text: z.string().describe("The text exactly as written, with line breaks as \\n. Empty string if unreadable."),
  line_count: z.number().int().describe("Number of text lines in the crop."),
  font_candidates: z
    .array(
      z.object({
        name: z.string().describe("A real font family name. Prefer a Google Fonts family when it is visually equivalent."),
        confidence: z.number().describe("0 to 1. Be honest: 0.9 only if you are nearly sure."),
      }),
    )
    .describe("Exactly 3 most likely fonts, best first."),
  classification: z.enum(FONT_CLASSES).describe("serif, sans, script, display, or mono."),
  style_tags: z.array(z.enum(STYLE_TAGS)).describe("Up to 5 visual traits of the lettering."),
  weight: z.number().int().describe("CSS weight 100 to 900 in steps of 100 (400 regular, 700 bold)."),
  italic: z.boolean(),
  all_caps: z.boolean().describe("True if the text is set in capitals as a style (not just because the words are acronyms)."),
  letter_spacing_em: z.number().describe("Tracking in em. 0 is normal, 0.1 is wide, negative is tight."),
  line_height: z.number().describe("Baseline-to-baseline distance divided by font size. 1.2 is typical. Use 1.2 for one line."),
  font_size_ratio: z.number().describe("Font size (em square) divided by the crop height, for ONE line. 0.0 to 1."),
  text_color: z.string().describe("Dominant fill color of the letters as #RRGGBB."),
  background_color: z.string().describe("Local background color behind the text as #RRGGBB."),
  alignment: z.enum(["left", "center", "right"]),
  quad: z
    .array(z.object({ x: z.number(), y: z.number() }))
    .describe(
      "Exactly 4 corners of the text block's plane as fractions 0..1 of the crop (x right, y down), in order: top-left, top-right, bottom-right, bottom-left. Follow rotation and perspective. For flat horizontal text this is a tight rectangle.",
    ),
});

export type Wire = z.infer<typeof wireSchema>;

export type Analysis = {
  text: string;
  lineCount: number;
  candidates: { name: string; confidence: number }[];
  classification: FontClass;
  styleTags: StyleTag[];
  weight: number;
  italic: boolean;
  allCaps: boolean;
  letterSpacingEm: number;
  lineHeight: number;
  fontSizeRatio: number;
  textColor: string;
  backgroundColor: string;
  alignment: "left" | "center" | "right";
  quad: Quad;
  /** True when the model's quad was unusable and we used the whole crop. */
  quadEstimated: boolean;
};

export class AnalysisParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AnalysisParseError";
  }
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

/** #abc, abc, #AABBCC, aabbcc -> #aabbcc. Returns null if not a color. */
export function normalizeHex(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(input.trim());
  if (!m) return null;
  let h = m[1]!.toLowerCase();
  if (h.length === 3) h = [...h].map((c) => c + c).join("");
  return `#${h}`;
}

/** Strip ```json fences and surrounding prose, then JSON.parse. */
export function extractJson(raw: string): unknown {
  let s = raw.trim();
  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(s);
  if (fence) s = fence[1]!;
  if (!s.startsWith("{")) {
    const a = s.indexOf("{");
    const b = s.lastIndexOf("}");
    if (a >= 0 && b > a) s = s.slice(a, b + 1);
  }
  try {
    return JSON.parse(s);
  } catch {
    throw new AnalysisParseError("The model did not return valid JSON.");
  }
}

const looseSchema = z.object({
  text: z.string().optional().default(""),
  line_count: z.coerce.number().optional(),
  font_candidates: z
    .array(z.object({ name: z.string(), confidence: z.coerce.number().optional() }))
    .optional()
    .default([]),
  classification: z.string().optional(),
  style_tags: z.array(z.string()).optional().default([]),
  weight: z.coerce.number().optional(),
  italic: z.boolean().optional().default(false),
  all_caps: z.boolean().optional().default(false),
  letter_spacing_em: z.coerce.number().optional(),
  line_height: z.coerce.number().optional(),
  font_size_ratio: z.coerce.number().optional(),
  text_color: z.string().optional(),
  background_color: z.string().optional(),
  alignment: z.string().optional(),
  quad: z.array(z.object({ x: z.coerce.number(), y: z.coerce.number() })).optional().default([]),
});

/**
 * Parse and normalize the model's JSON into a trusted `Analysis`.
 * Tolerant about formatting (fences, 3-digit hex, 0..100 confidence), strict
 * about structure: no usable font candidate or wrong types throws.
 */
export function parseAnalysis(raw: unknown): Analysis {
  const json = typeof raw === "string" ? extractJson(raw) : raw;
  const parsed = looseSchema.safeParse(json);
  if (!parsed.success) throw new AnalysisParseError("The analysis had an unexpected shape.");
  const w = parsed.data;

  // Candidates: confidence 0..1 (accept 0..100), dedupe by name, best first, max 3.
  const seen = new Set<string>();
  const candidates = w.font_candidates
    .map((c) => {
      let conf = num(c.confidence, 0.3);
      if (conf > 1 && conf <= 100) conf /= 100;
      return { name: c.name.trim(), confidence: Math.round(clamp(conf, 0, 1) * 100) / 100 };
    })
    .filter((c) => {
      const k = c.name.toLowerCase();
      if (!c.name || seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, 3);
  if (candidates.length === 0) throw new AnalysisParseError("The analysis had no font candidates.");

  const classification: FontClass = (FONT_CLASSES as readonly string[]).includes(w.classification ?? "")
    ? (w.classification as FontClass)
    : "sans";
  const styleTags = [...new Set(w.style_tags)]
    .filter((t): t is StyleTag => (STYLE_TAGS as readonly string[]).includes(t))
    .slice(0, 5);

  const weight = clamp(Math.round(num(w.weight, 400) / 100) * 100, 100, 900);
  const alignment = w.alignment === "center" || w.alignment === "right" ? w.alignment : "left";

  const quad = sanitizeQuad(w.quad);
  const text = w.text.replace(/\r/g, "").trim();
  const lines = typeof w.line_count === "number" && Number.isFinite(w.line_count) ? Math.round(w.line_count) : 0;

  return {
    text,
    lineCount: clamp(lines > 0 ? lines : text ? text.split("\n").length : 1, 1, 20),
    candidates,
    classification,
    styleTags,
    weight,
    italic: w.italic,
    allCaps: w.all_caps,
    letterSpacingEm: Math.round(clamp(num(w.letter_spacing_em, 0), -0.1, 0.6) * 1000) / 1000,
    lineHeight: Math.round(clamp(num(w.line_height, 1.2), 0.8, 2.5) * 100) / 100,
    fontSizeRatio: Math.round(clamp(num(w.font_size_ratio, 0.5), 0.01, 1) * 1000) / 1000,
    textColor: normalizeHex(w.text_color) ?? "#000000",
    backgroundColor: normalizeHex(w.background_color) ?? "#ffffff",
    alignment,
    quad: quad ?? FULL_QUAD,
    quadEstimated: !quad,
  };
}
