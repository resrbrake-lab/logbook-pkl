// Manual end-to-end check of the edit pipeline on the sample menu (no model keys needed).
// Usage: npx tsx scripts/try-edit.mts <outDir> [text]
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { LocalEditor } from "../src/lib/edit/editors";
import { GeminiEditor } from "../src/lib/edit/gemini-editor";
import { ensureFont } from "../src/lib/edit/fonts-server";
import { tesseractOcr } from "../src/lib/edit/ocr-server";
import { runEdit, type SelectionJob } from "../src/lib/edit/pipeline";
import type { EditStyle } from "../src/lib/edit/style";

const out = process.argv[2] ?? ".";
const W = 800;
const H = 1000;
const pc = (x: number, y: number) => ({ x: (x / W) * 100, y: (y / H) * 100 });
const box = (x0: number, y0: number, x1: number, y1: number) => ({ x: (x0 / W) * 100, y: (y0 / H) * 100, w: ((x1 - x0) / W) * 100, h: ((y1 - y0) / H) * 100 });

const title: EditStyle = {
  family: "Tinos", weight: 700, italic: false, category: "serif", approximate: false,
  fontSizePx: 52, lineHeight: 1.2, letterSpacingEm: 0.12, allCaps: true,
  textColor: "#e8d9a8", backgroundColor: "#1f4d3d", alignment: "center",
  originalText: "SUNDAY BRUNCH", lineCount: 1,
  quad: [pc(130, 150), pc(665, 150), pc(665, 195), pc(130, 195)],
};

const cases: Record<string, { text: string; box: ReturnType<typeof box> }> = {
  same: { text: "SATURDAY BRUNCH", box: box(100, 135, 700, 210) },
  short: { text: "BRUNCH", box: box(100, 135, 700, 210) },
  long: { text: "SATURDAY BRUNCH AND LIVE MUSIC", box: box(100, 135, 700, 210) },
  huge: { text: "SATURDAY BRUNCH AND LIVE MUSIC WITH FRIENDS AND FAMILY EVERY WEEK", box: box(100, 135, 700, 210) },
};

const only = process.argv[3];
const input = await readFile(path.join(import.meta.dirname, "..", "public", "samples", "sample-menu.png"));
for (const [name, c] of Object.entries(cases)) {
  if (only && only !== name) continue;
  const jobs: SelectionJob[] = [{ box: c.box, replaceWith: c.text, style: title }];
  const t0 = Date.now();
  const key = process.env.GEMINI_API_KEY;
  const editor = key ? new GeminiEditor(key) : new LocalEditor();
  const res = await runEdit(input, jobs, { editor, ocr: tesseractOcr, loadFont: ensureFont }, { refine: !!key && process.env.EDIT_REFINE !== "0", maxRetries: 2 });
  const ms = Date.now() - t0;
  if (res.ok) {
    await writeFile(path.join(out, `edit-${name}.png`), res.png);
    console.log(name, "OK", res.engine.name, ms + "ms", JSON.stringify(res.selections.map((s) => ({ refined: s.refined, tries: s.polishAttempts, strategy: s.strategy, lines: s.lines, fs: s.fontSizePx, scale: s.scale, exp: s.expandedByPx, ocr: s.verification.ocrText, score: s.verification.score }))), res.warnings);
  } else {
    console.log(name, "FAIL", ms + "ms", res.code, res.message, JSON.stringify(res.suggestions ?? []));
  }
}
process.exit(0);
