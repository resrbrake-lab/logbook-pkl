import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { LocalEditor, type ImageEditor } from "./editors";
import type { OcrEngine } from "./ocr-server";
import { decodeImage, runEdit, type PipelineDeps, type SelectionJob } from "./pipeline";
import type { EditStyle } from "./style";

const FAMILY = "Liberation Sans";
const hasFont = GlobalFonts.families.some((f) => f.family === FAMILY);
const W = 400;
const H = 300;

/** Gradient background, bold title, optional bar below it. */
async function makeImage(opts: { bar?: boolean } = {}): Promise<Buffer> {
  const c = createCanvas(W, H);
  const ctx = c.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#1c4a3a");
  g.addColorStop(1, "#2c6a54");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#e8d9a8";
  ctx.font = `bold 36px "${FAMILY}"`;
  ctx.textBaseline = "alphabetic";
  ctx.fillText("HELLO WORLD", 100, 100);
  if (opts.bar) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(40, 118, 320, 12);
  }
  return sharp(c.toBuffer("image/png")).png().toBuffer();
}

const pc = (x: number, y: number) => ({ x: (x / W) * 100, y: (y / H) * 100 });
const style: EditStyle = {
  family: "Tinos", weight: 700, italic: false, category: "sans", approximate: false,
  fontSizePx: 36, lineHeight: 1.2, letterSpacingEm: 0, allCaps: true,
  textColor: "#e8d9a8", backgroundColor: "#1c4a3a", alignment: "center",
  originalText: "HELLO WORLD", lineCount: 1,
  quad: [pc(100, 70), pc(330, 70), pc(330, 108), pc(100, 108)],
};
const box = { x: (40 / W) * 100, y: (55 / H) * 100, w: (320 / W) * 100, h: (65 / H) * 100 };
const job = (text: string, patch: Partial<EditStyle> = {}): SelectionJob => ({ box, replaceWith: text, style: { ...style, ...patch } });

/** Echoes the text the pipeline expects, so the checks pass without a real OCR engine. */
const echoOcr = (): OcrEngine & { calls: number } => ({
  calls: 0,
  async read() {
    this.calls++;
    return current;
  },
});
let current = "";

const deps = (over: Partial<PipelineDeps> = {}): PipelineDeps => ({
  editor: new LocalEditor(),
  ocr: echoOcr(),
  loadFont: async () => FAMILY,
  ...over,
});

describe.skipIf(!hasFont)("runEdit", () => {
  it("replaces text, keeps every pixel outside the edited area, and reports what it did", async () => {
    const input = await makeImage();
    current = "SATURDAY";
    const res = await runEdit(input, [job("SATURDAY")], deps());
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const before = await decodeImage(input);
    const after = await decodeImage(res.png);
    expect(after.width).toBe(W);
    // Corners are far from the edit and must be byte-identical.
    for (const [x, y] of [[0, 0], [W - 1, 0], [0, H - 1], [W - 1, H - 1], [200, 250]] as const) {
      const i = (y * W + x) * 4;
      expect(Array.from(after.data.slice(i, i + 4))).toEqual(Array.from(before.data.slice(i, i + 4)));
    }
    // ... and the title area did change.
    let diff = 0;
    for (let x = 100; x < 330; x++) diff += Math.abs(after.data[(85 * W + x) * 4]! - before.data[(85 * W + x) * 4]!);
    expect(diff).toBeGreaterThan(0);
    expect(res.selections[0]).toMatchObject({ index: 0, lines: 1, family: "Tinos" });
    expect(res.engine).toEqual({ name: "local", quality: "basic" });
  });

  it("grows into empty space below when the text needs a second line", async () => {
    current = "HELLO WORLD HELLO";
    const res = await runEdit(await makeImage(), [job(current)], deps());
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.selections[0]!.lines).toBe(2);
    expect(res.selections[0]!.strategy).toMatch(/expanded/);
    expect(res.selections[0]!.expandedByPx).toBeGreaterThan(0);
    expect(res.warnings.join(" ")).toMatch(/grew/);
  });

  it("stops with a clear collision and a shorter suggestion, without calling the image engine", async () => {
    let erased = 0;
    const editor: ImageEditor = {
      name: "spy", quality: "basic",
      async erase(a) { erased++; return a.window; },
    };
    const res = await runEdit(await makeImage({ bar: true }), [job("HELLO WORLD HELLO")], deps({ editor }));
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.code).toBe("collision");
    expect(res.suggestions?.[0]?.index).toBe(0);
    expect(res.suggestions?.[0]?.text.length).toBeGreaterThan(0);
    expect(res.suggestions![0]!.needed).toBeGreaterThan(res.suggestions![0]!.available);
    expect(erased).toBe(0);
  });

  it("fails verification when OCR reads something else, and returns no image", async () => {
    current = "TOTALLY DIFFERENT";
    const res = await runEdit(await makeImage(), [job("SATURDAY")], deps());
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe("verification_failed");
  });

  it("does not fail script lettering on a bad OCR read (advisory only)", async () => {
    current = "garbage";
    const res = await runEdit(await makeImage(), [job("Saturday", { category: "script" })], deps());
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.warnings.join(" ")).toMatch(/review/i);
  });

  it("retries the AI polish at most twice, then keeps the plain render", async () => {
    let polishCalls = 0;
    const editor: ImageEditor = {
      name: "fake-ai", quality: "ai",
      async erase(a) { return a.window; },
      async refine(a) { polishCalls++; return a.window; },
    };
    // OCR: wrong for the three polished candidates, right for the plain render.
    let n = 0;
    const ocr: OcrEngine = { async read() { return ++n <= 3 ? "WRONG WORDS" : "SATURDAY"; } };
    const res = await runEdit(await makeImage(), [job("SATURDAY")], { editor, ocr, loadFont: async () => FAMILY }, { refine: true, maxRetries: 2 });
    expect(polishCalls).toBe(3);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.selections[0]).toMatchObject({ refined: false, polishAttempts: 3 });
    expect(res.warnings.join(" ")).toMatch(/plain render/);
  });

  it("accepts a polish that keeps the wording", async () => {
    const editor: ImageEditor = {
      name: "fake-ai", quality: "ai",
      async erase(a) { return a.window; },
      async refine(a) { return a.window; },
    };
    const ocr: OcrEngine = { async read() { return "SATURDAY"; } };
    const res = await runEdit(await makeImage(), [job("SATURDAY")], { editor, ocr, loadFont: async () => FAMILY }, { refine: true });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.selections[0]).toMatchObject({ refined: true, polishAttempts: 1 });
  });

  it("returns an engine error (not a crash) when the image engine throws", async () => {
    const editor: ImageEditor = { name: "broken", quality: "ai", async erase() { throw new Error("upstream 500"); } };
    const res = await runEdit(await makeImage(), [job("SATURDAY")], deps({ editor }));
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe("engine_error");
      expect(res.message).not.toMatch(/upstream/); // internal detail stays server-side
    }
  });

  it("reports a font problem instead of throwing", async () => {
    const res = await runEdit(await makeImage(), [job("SATURDAY")], deps({ loadFont: async () => { throw new Error("offline"); } }));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe("font_unavailable");
  });
});
