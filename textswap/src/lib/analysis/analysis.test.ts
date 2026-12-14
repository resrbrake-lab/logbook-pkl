import { describe, expect, it } from "vitest";
import { analyzeSelection } from "./analyze";
import { analyzeQuad, isConvex, orderQuad, quadToImagePercent, sanitizeQuad, FULL_QUAD, type Point } from "./quad";
import { AnalysisParseError, extractJson, normalizeHex, parseAnalysis } from "./schema";
import type { VisionClient } from "./vision";

const goodWire = {
  text: "SUNDAY BRUNCH",
  line_count: 1,
  font_candidates: [
    { name: "Playfair Display", confidence: 0.82 },
    { name: "Bodoni Moda", confidence: 0.1 },
    { name: "DM Serif Display", confidence: 0.05 },
  ],
  classification: "serif",
  style_tags: ["didone", "high-contrast"],
  weight: 700,
  italic: false,
  all_caps: true,
  letter_spacing_em: 0.12,
  line_height: 1.2,
  font_size_ratio: 0.62,
  text_color: "#E9D8A6",
  background_color: "#1F4A3D",
  alignment: "center",
  quad: [
    { x: 0.05, y: 0.1 },
    { x: 0.95, y: 0.1 },
    { x: 0.95, y: 0.9 },
    { x: 0.05, y: 0.9 },
  ],
};

describe("extractJson", () => {
  it("parses plain, fenced and prose-wrapped JSON", () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('Here you go: {"a":1} done')).toEqual({ a: 1 });
  });
  it("throws a typed error on garbage", () => {
    expect(() => extractJson("not json")).toThrow(AnalysisParseError);
  });
});

describe("normalizeHex", () => {
  it("normalizes variants", () => {
    expect(normalizeHex("#ABC")).toBe("#aabbcc");
    expect(normalizeHex("e9d8a6")).toBe("#e9d8a6");
    expect(normalizeHex(" #FFFFFF ")).toBe("#ffffff");
  });
  it("rejects non colors", () => {
    expect(normalizeHex("red")).toBeNull();
    expect(normalizeHex("#12345")).toBeNull();
    expect(normalizeHex(42)).toBeNull();
  });
});

describe("parseAnalysis", () => {
  it("parses a valid response into camelCase", () => {
    const a = parseAnalysis(JSON.stringify(goodWire));
    expect(a).toMatchObject({
      text: "SUNDAY BRUNCH",
      lineCount: 1,
      classification: "serif",
      weight: 700,
      allCaps: true,
      textColor: "#e9d8a6",
      backgroundColor: "#1f4a3d",
      alignment: "center",
      quadEstimated: false,
    });
    expect(a.candidates[0]).toEqual({ name: "Playfair Display", confidence: 0.82 });
    expect(a.quad).toHaveLength(4);
  });

  it("accepts a fenced response", () => {
    expect(parseAnalysis("```json\n" + JSON.stringify(goodWire) + "\n```").text).toBe("SUNDAY BRUNCH");
  });

  it("snaps and clamps out-of-range numbers", () => {
    const a = parseAnalysis({
      ...goodWire,
      weight: 650,
      letter_spacing_em: 5,
      line_height: 0.1,
      font_size_ratio: 3,
    });
    expect(a.weight).toBe(700);
    expect(a.letterSpacingEm).toBe(0.6);
    expect(a.lineHeight).toBe(0.8);
    expect(a.fontSizeRatio).toBe(1);
  });

  it("accepts 0..100 confidences, sorts, dedupes and caps at 3", () => {
    const a = parseAnalysis({
      ...goodWire,
      font_candidates: [
        { name: "A", confidence: 20 },
        { name: "B", confidence: 70 },
        { name: "b", confidence: 90 },
        { name: "C", confidence: 10 },
        { name: "D", confidence: 5 },
      ],
    });
    expect(a.candidates.map((c) => c.name)).toEqual(["B", "A", "C"]);
    expect(a.candidates[0]?.confidence).toBe(0.7);
  });

  it("falls back for unknown enums and bad colors instead of failing", () => {
    const a = parseAnalysis({
      ...goodWire,
      classification: "fancy",
      alignment: "justify",
      text_color: "gold",
      style_tags: ["didone", "nonsense"],
    });
    expect(a.classification).toBe("sans");
    expect(a.alignment).toBe("left");
    expect(a.textColor).toBe("#000000");
    expect(a.styleTags).toEqual(["didone"]);
  });

  it("uses the whole crop when the quad is unusable and says so", () => {
    const a = parseAnalysis({ ...goodWire, quad: [{ x: 0, y: 0 }] });
    expect(a.quad).toEqual(FULL_QUAD);
    expect(a.quadEstimated).toBe(true);
  });

  it("throws when there is no usable font candidate", () => {
    expect(() => parseAnalysis({ ...goodWire, font_candidates: [] })).toThrow(AnalysisParseError);
    expect(() => parseAnalysis({ ...goodWire, font_candidates: [{ name: "  ", confidence: 1 }] })).toThrow(
      /no font candidates/,
    );
  });

  it("throws on wrong types", () => {
    expect(() => parseAnalysis({ ...goodWire, font_candidates: "Inter" })).toThrow(AnalysisParseError);
    expect(() => parseAnalysis("[]")).toThrow(AnalysisParseError);
  });

  it("derives line count from text when missing", () => {
    const { line_count: _omit, ...rest } = goodWire;
    expect(parseAnalysis({ ...rest, text: "A\nB\nC" }).lineCount).toBe(3);
  });
});

describe("quad helpers", () => {
  const rect: Point[] = [
    { x: 0.1, y: 0.1 },
    { x: 0.9, y: 0.1 },
    { x: 0.9, y: 0.9 },
    { x: 0.1, y: 0.9 },
  ];

  it("orders shuffled points TL, TR, BR, BL", () => {
    const shuffled = [rect[2]!, rect[0]!, rect[3]!, rect[1]!];
    expect(orderQuad(shuffled)).toEqual(rect);
  });

  it("detects non-convex shapes and tiny areas", () => {
    expect(isConvex(rect)).toBe(true);
    expect(
      isConvex([
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 0.2, y: 0.2 },
        { x: 0, y: 1 },
      ]),
    ).toBe(false);
    expect(
      sanitizeQuad([
        { x: 0.4, y: 0.4 },
        { x: 0.45, y: 0.4 },
        { x: 0.45, y: 0.45 },
        { x: 0.4, y: 0.45 },
      ]),
    ).toBeNull();
  });

  it("clamps points outside the crop", () => {
    const q = sanitizeQuad([
      { x: -0.2, y: -0.1 },
      { x: 1.3, y: 0 },
      { x: 1.2, y: 1.2 },
      { x: 0, y: 1.1 },
    ]);
    expect(q).not.toBeNull();
    expect(q!.every((p) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1)).toBe(true);
  });

  it("measures zero rotation and no perspective for a rectangle", () => {
    const g = analyzeQuad(rect as never, 800, 200);
    expect(g.rotationDeg).toBe(0);
    expect(g.hasPerspective).toBe(false);
    expect(g.isAxisAligned).toBe(true);
  });

  it("measures rotation in pixel space, not fraction space", () => {
    // Top edge rises 0.1 of height 100px over 0.8 of width 800px => atan(10/640) ~ 0.9deg
    const tilted: Point[] = [
      { x: 0.1, y: 0.2 },
      { x: 0.9, y: 0.1 },
      { x: 0.9, y: 0.9 },
      { x: 0.1, y: 0.9 },
    ];
    const g = analyzeQuad(tilted as never, 800, 100);
    expect(g.rotationDeg).toBeCloseTo(-0.9, 1);
    // Same fractions on a square crop are a much steeper angle.
    expect(Math.abs(analyzeQuad(tilted as never, 100, 100).rotationDeg)).toBeGreaterThan(7);
  });

  it("flags perspective when top and bottom edges differ", () => {
    const keystone: Point[] = [
      { x: 0.2, y: 0.1 },
      { x: 0.8, y: 0.1 },
      { x: 0.95, y: 0.9 },
      { x: 0.05, y: 0.9 },
    ];
    const g = analyzeQuad(keystone as never, 600, 300);
    expect(g.hasPerspective).toBe(true);
    expect(g.isAxisAligned).toBe(false);
  });

  it("maps crop fractions into image percent", () => {
    const q = quadToImagePercent(FULL_QUAD, { x: 10, y: 20, w: 50, h: 10 });
    expect(q[0]).toEqual({ x: 10, y: 20 });
    expect(q[2]).toEqual({ x: 60, y: 30 });
  });
});

describe("analyzeSelection", () => {
  const part = { base64: "AAAA", type: "image/jpeg" as const };
  const input = {
    crop: part,
    context: part,
    meta: {
      box: { x: 10, y: 20, w: 50, h: 10 },
      cropWidth: 800,
      cropHeight: 100,
      naturalWidth: 1600,
      naturalHeight: 2000,
    },
  };

  it("runs parse, match and geometry end to end with a fake model", async () => {
    let seen: unknown;
    const client: VisionClient = {
      async describe(req) {
        seen = req;
        return JSON.stringify(goodWire);
      },
    };
    const r = await analyzeSelection(client, input);
    expect(seen).toMatchObject({ meta: { box: input.meta.box } });
    expect(r.match.family).toBe("Playfair Display");
    expect(r.match.approximate).toBe(false);
    // crop height in source pixels = 10% of 2000 = 200; ratio 0.62 -> 124
    expect(r.fontSizePx).toBe(124);
    expect(r.geometry.isAxisAligned).toBe(true);
    expect(r.geometry.imageQuad[0]).toEqual({ x: 12.5, y: 21 });
  });

  it("propagates a parse error when the model returns junk", async () => {
    const client: VisionClient = { describe: async () => "sorry, I cannot" };
    await expect(analyzeSelection(client, input)).rejects.toBeInstanceOf(AnalysisParseError);
  });
});
