import type { FontEntry } from "./types";

/**
 * Google Fonts CSS2 URL for a set of weights of one family.
 * The API returns 400 for any weight/italic the family doesn't have, so the
 * caller must only pass values taken from the catalog.
 */
export function googleFontsUrl(
  entry: Pick<FontEntry, "family" | "italic">,
  variants: { weight: number; italic?: boolean }[],
): string {
  const family = encodeURIComponent(entry.family).replace(/%20/g, "+");
  const uniq = [...new Map(variants.map((v) => [`${v.italic ? 1 : 0},${v.weight}`, v])).values()];
  const sorted = uniq.sort((a, b) => Number(!!a.italic) - Number(!!b.italic) || a.weight - b.weight);
  const spec = entry.italic
    ? `ital,wght@${sorted.map((v) => `${v.italic ? 1 : 0},${v.weight}`).join(";")}`
    : `wght@${[...new Set(sorted.map((v) => v.weight))].join(";")}`;
  return `https://fonts.googleapis.com/css2?family=${family}:${spec}&display=swap`;
}

/** Generic fallback stack for a category. */
export const FALLBACK_STACK = {
  serif: "Georgia, 'Times New Roman', serif",
  sans: "system-ui, -apple-system, 'Segoe UI', sans-serif",
  script: "'Brush Script MT', cursive",
  display: "Impact, system-ui, sans-serif",
  mono: "ui-monospace, Menlo, monospace",
} as const;
