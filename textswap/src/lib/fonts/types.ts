export const FONT_CLASSES = ["serif", "sans", "script", "display", "mono"] as const;
export type FontClass = (typeof FONT_CLASSES)[number];

/** Visual traits used to find the closest font when the model's guess is not in the catalog. */
export const STYLE_TAGS = [
  "geometric",
  "humanist",
  "grotesque",
  "oldstyle",
  "transitional",
  "didone",
  "slab",
  "rounded",
  "condensed",
  "wide",
  "handwritten",
  "brush",
  "formal-script",
  "casual-script",
  "blackletter",
  "art-deco",
  "roman-caps",
  "techno",
  "pixel",
  "high-contrast",
  "monoline",
  "heavy-display",
] as const;
export type StyleTag = (typeof STYLE_TAGS)[number];

export type FontEntry = {
  family: string;
  category: FontClass;
  /** Weights Google Fonts serves for this family. */
  weights: readonly number[];
  /** True if a real italic is served (otherwise italic is synthesized). */
  italic: boolean;
  tags: readonly StyleTag[];
};

export type FontChoice = { family: string; weight: number; italic: boolean };
