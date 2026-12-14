import { FONT_CATALOG, getFont, normalizeName, resolveAlias } from "./catalog";
import type { FontChoice, FontClass, FontEntry, StyleTag } from "./types";

export type Candidate = { name: string; confidence: number };

export type MatchInput = {
  candidates: Candidate[];
  classification: FontClass;
  styleTags: readonly StyleTag[];
  weight: number;
  italic: boolean;
};

export type FontAlternative = { family: string; category: FontClass; score: number };

export type FontMatch = FontChoice & {
  category: FontClass;
  /** 0..1 confidence that this is (or looks like) the original font. */
  score: number;
  /** True when we are showing a nearest-style font, not the detected one. */
  approximate: boolean;
  /** True when the family has no real italic and italic must be synthesized. */
  syntheticItalic: boolean;
  /** Which candidate the model named, if any. */
  matchedFrom: string | null;
  reason: string;
  alternatives: FontAlternative[];
};

/** Below this the model's named font is not trusted and we pick by style. */
export const MIN_TRUSTED_SCORE = 0.55;
/** Below this a trusted match is still flagged "approximate". */
export const EXACT_SCORE = 0.75;
const ALIAS_PENALTY = 0.8;
const CATEGORY_MISMATCH_PENALTY = 0.75;

export function nearestWeight(available: readonly number[], target: number): number {
  let best = available[0] ?? 400;
  for (const w of available) {
    const d = Math.abs(w - target);
    const bd = Math.abs(best - target);
    if (d < bd || (d === bd && w > best)) best = w; // tie: prefer heavier
  }
  return best;
}

type Resolved = { entry: FontEntry; via: "exact" | "alias" };

/** Find a catalog font for a name the model gave us. */
export function resolveFontName(name: string): Resolved | null {
  const direct = getFont(name);
  if (direct) return { entry: direct, via: "exact" };
  const alias = resolveAlias(name);
  if (alias) return { entry: alias, via: "alias" };
  // "Playfair Display Bold" / "Montserrat-SemiBold": strip trailing style words.
  const stripped = normalizeName(name).replace(
    /(extrabold|semibold|demibold|extralight|ultralight|regular|medium|italic|oblique|bold|light|black|thin|heavy|book|roman|condensed)+$/,
    "",
  );
  if (stripped && stripped !== normalizeName(name)) {
    const hit = FONT_CATALOG.find((e) => normalizeName(e.family) === stripped) ?? undefined;
    if (hit) return { entry: hit, via: "exact" };
    const a = resolveAlias(stripped);
    if (a) return { entry: a, via: "alias" };
  }
  return null;
}

/** 0..1: how close a catalog font is to the target style. */
export function styleSimilarity(font: FontEntry, t: Pick<MatchInput, "classification" | "styleTags" | "weight" | "italic">): number {
  let score = 0;

  if (font.category === t.classification) score += 0.45;
  else if (
    (font.category === "script" && t.classification === "display") ||
    (font.category === "display" && t.classification === "script") ||
    (font.category === "display" && t.classification === "sans") ||
    (font.category === "sans" && t.classification === "display")
  ) {
    score += 0.15;
  }

  const a = new Set(font.tags);
  const b = new Set(t.styleTags);
  const union = new Set([...a, ...b]).size;
  const inter = [...a].filter((x) => b.has(x)).length;
  score += (union ? inter / union : 0) * 0.35;

  const w = nearestWeight(font.weights, t.weight);
  score += (1 - Math.min(1, Math.abs(w - t.weight) / 800)) * 0.1;

  if (!t.italic || font.italic) score += 0.05;

  // Width traits are strong signals: condensed vs wide must agree.
  const wantsCondensed = b.has("condensed");
  const wantsWide = b.has("wide");
  if (wantsCondensed === a.has("condensed") && wantsWide === a.has("wide")) score += 0.05;

  return Math.min(1, score);
}

export function matchFont(input: MatchInput, maxAlternatives = 4): FontMatch {
  const target = input;

  // 1) Trust a named font only if it is in our catalog (or a known alias).
  let best: { entry: FontEntry; effective: number; from: string; via: "exact" | "alias"; conf: number } | null = null;
  for (const c of input.candidates) {
    const res = resolveFontName(c.name);
    if (!res) continue;
    let eff = c.confidence * (res.via === "alias" ? ALIAS_PENALTY : 1);
    if (res.entry.category !== input.classification) eff *= CATEGORY_MISMATCH_PENALTY;
    if (!best || eff > best.effective) best = { entry: res.entry, effective: eff, from: c.name, via: res.via, conf: c.confidence };
  }

  const ranked = FONT_CATALOG.map((e) => ({ entry: e, score: styleSimilarity(e, target) })).sort(
    (x, y) => y.score - x.score,
  );

  let chosen: FontEntry;
  let score: number;
  let approximate: boolean;
  let matchedFrom: string | null = null;
  let reason: string;

  if (best && best.effective >= MIN_TRUSTED_SCORE) {
    chosen = best.entry;
    score = best.effective;
    matchedFrom = best.from;
    approximate = best.via === "alias" || best.effective < EXACT_SCORE;
    reason =
      best.via === "alias"
        ? `"${best.from}" is not free. ${chosen.family} is the closest free font.`
        : approximate
          ? `Likely ${chosen.family}, but not certain.`
          : `Matches ${chosen.family}.`;
  } else {
    const top = ranked[0]!;
    chosen = top.entry;
    score = Math.min(top.score, best ? Math.max(best.effective, 0.3) : top.score) * 0.9;
    approximate = true;
    reason = best
      ? `Low confidence in "${best.from}". Using the closest ${input.classification} style instead.`
      : `Font not recognized. Using the closest ${input.classification} style.`;
  }

  const weight = nearestWeight(chosen.weights, input.weight);
  const alternatives = ranked
    .filter((r) => r.entry.family !== chosen.family)
    .slice(0, maxAlternatives)
    .map((r) => ({ family: r.entry.family, category: r.entry.category, score: round2(r.score) }));

  return {
    family: chosen.family,
    category: chosen.category,
    weight,
    italic: input.italic,
    syntheticItalic: input.italic && !chosen.italic,
    score: round2(Math.max(0, Math.min(1, score))),
    approximate,
    matchedFrom,
    reason,
    alternatives,
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Validate a user override against the catalog; snaps weight to an available one. */
export function normalizeChoice(choice: FontChoice): (FontChoice & { syntheticItalic: boolean }) | null {
  const entry = getFont(choice.family);
  if (!entry) return null;
  return {
    family: entry.family,
    weight: nearestWeight(entry.weights, choice.weight),
    italic: choice.italic,
    syntheticItalic: choice.italic && !entry.italic,
  };
}
