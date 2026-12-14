import { describe, expect, it } from "vitest";
import { FONT_CATALOG, getFont, resolveAlias } from "./catalog";
import { googleFontsUrl } from "./google";
import { matchFont, nearestWeight, normalizeChoice, resolveFontName, styleSimilarity, type MatchInput } from "./match";

const base: MatchInput = {
  candidates: [{ name: "Playfair Display", confidence: 0.9 }],
  classification: "serif",
  styleTags: ["didone", "high-contrast"],
  weight: 700,
  italic: false,
};

describe("catalog", () => {
  it("is large and has unique families", () => {
    expect(FONT_CATALOG.length).toBeGreaterThanOrEqual(150);
    const names = FONT_CATALOG.map((f) => f.family.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });
  it("every alias points at a catalog font", () => {
    for (const n of ["Helvetica", "Gotham", "Futura", "Didot", "Garamond", "Impact", "Georgia", "Times New Roman"]) {
      expect(resolveAlias(n), n).toBeDefined();
    }
  });
  it("looks up case- and punctuation-insensitively", () => {
    expect(getFont("playfair display")?.family).toBe("Playfair Display");
    expect(getFont("Source-Sans 3")?.family).toBe("Source Sans 3");
  });
});

describe("resolveFontName", () => {
  it("exact, alias, and style-suffix names", () => {
    expect(resolveFontName("Montserrat")).toMatchObject({ via: "exact" });
    expect(resolveFontName("Helvetica Neue")).toMatchObject({ via: "alias" });
    expect(resolveFontName("Montserrat-SemiBold")?.entry.family).toBe("Montserrat");
    expect(resolveFontName("Playfair Display Bold")?.entry.family).toBe("Playfair Display");
  });
  it("returns null for unknown fonts", () => {
    expect(resolveFontName("Zorblax Pro")).toBeNull();
  });
});

describe("nearestWeight", () => {
  it("snaps to the closest available weight, ties go heavier", () => {
    expect(nearestWeight([400, 700], 500)).toBe(400);
    expect(nearestWeight([400, 700], 600)).toBe(700);
    expect(nearestWeight([400, 600], 500)).toBe(600);
    expect(nearestWeight([400], 900)).toBe(400);
  });
});

describe("matchFont", () => {
  it("accepts a confident exact catalog match without the approximate flag", () => {
    const m = matchFont(base);
    expect(m.family).toBe("Playfair Display");
    expect(m.approximate).toBe(false);
    expect(m.score).toBe(0.9);
    expect(m.weight).toBe(700);
    expect(m.matchedFrom).toBe("Playfair Display");
    expect(m.alternatives.length).toBeGreaterThan(0);
    expect(m.alternatives.every((a) => a.family !== "Playfair Display")).toBe(true);
  });

  it("maps a commercial font to a free alias and marks it approximate", () => {
    const m = matchFont({
      ...base,
      candidates: [{ name: "Didot", confidence: 0.95 }],
    });
    expect(m.family).toBe("Bodoni Moda");
    expect(m.approximate).toBe(true);
    expect(m.reason).toMatch(/not free/);
  });

  it("falls back to the nearest style when confidence is low", () => {
    const m = matchFont({
      candidates: [{ name: "Playfair Display", confidence: 0.2 }],
      classification: "script",
      styleTags: ["formal-script"],
      weight: 400,
      italic: false,
    });
    expect(m.approximate).toBe(true);
    expect(m.category).toBe("script");
  });

  it("falls back when the model names a font we do not have", () => {
    const m = matchFont({
      candidates: [{ name: "Zorblax Pro", confidence: 0.9 }],
      classification: "sans",
      styleTags: ["geometric"],
      weight: 400,
      italic: false,
    });
    expect(m.approximate).toBe(true);
    expect(m.category).toBe("sans");
    expect(m.matchedFrom).toBeNull();
  });

  it("penalizes a category mismatch", () => {
    // Model says sans but named a serif font with 0.7 confidence: 0.7 * 0.75 < 0.75 -> approximate.
    const m = matchFont({ ...base, classification: "sans", candidates: [{ name: "Playfair Display", confidence: 0.7 }] });
    expect(m.approximate).toBe(true);
  });

  it("picks the best of several candidates", () => {
    const m = matchFont({
      ...base,
      candidates: [
        { name: "Zorblax", confidence: 0.9 },
        { name: "Bodoni Moda", confidence: 0.8 },
        { name: "Playfair Display", confidence: 0.4 },
      ],
    });
    expect(m.family).toBe("Bodoni Moda");
  });

  it("snaps weight to what the family offers and flags synthetic italic", () => {
    const m = matchFont({
      candidates: [{ name: "Bebas Neue", confidence: 0.9 }],
      classification: "display",
      styleTags: ["condensed"],
      weight: 700,
      italic: true,
    });
    expect(m.family).toBe("Bebas Neue");
    expect(m.weight).toBe(400);
    expect(m.syntheticItalic).toBe(true);
  });

  it("scores stay within 0..1", () => {
    const m = matchFont({ ...base, candidates: [] });
    expect(m.score).toBeGreaterThanOrEqual(0);
    expect(m.score).toBeLessThanOrEqual(1);
  });
});

describe("styleSimilarity", () => {
  it("prefers the same category and shared tags", () => {
    const playfair = getFont("Playfair Display")!;
    const inter = getFont("Inter")!;
    const t = { classification: "serif" as const, styleTags: ["didone" as const], weight: 700, italic: false };
    expect(styleSimilarity(playfair, t)).toBeGreaterThan(styleSimilarity(inter, t));
  });
});

describe("normalizeChoice", () => {
  it("validates against the catalog and snaps weight", () => {
    expect(normalizeChoice({ family: "lora", weight: 800, italic: false })).toEqual({
      family: "Lora",
      weight: 700,
      italic: false,
      syntheticItalic: false,
    });
    expect(normalizeChoice({ family: "Nope", weight: 400, italic: false })).toBeNull();
  });
});

describe("googleFontsUrl", () => {
  it("builds a css2 URL with the ital axis only when the family has italics", () => {
    expect(googleFontsUrl({ family: "Playfair Display", italic: true }, [{ weight: 700 }])).toBe(
      "https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,700&display=swap",
    );
    expect(googleFontsUrl({ family: "Bebas Neue", italic: false }, [{ weight: 400 }, { weight: 400, italic: true }])).toBe(
      "https://fonts.googleapis.com/css2?family=Bebas+Neue:wght@400&display=swap",
    );
  });
});
