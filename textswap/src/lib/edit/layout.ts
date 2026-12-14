export type Align = "left" | "center" | "right";

/** Width in px of `text` at `fontSizePx`, including letter spacing. */
export type Measure = (text: string, fontSizePx: number) => number;

/** Smallest allowed font size, as a share of the original. */
export const MIN_SCALE = 0.85;

/**
 * Greedy word wrap. Explicit newlines are kept, blank lines are kept, and a
 * single word wider than the line is split by characters so nothing overflows.
 */
export function wrapGreedy(text: string, maxWidth: number, measure: Measure, fontSizePx: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.replace(/\r/g, "").split("\n")) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }
    let line = "";
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (measure(candidate, fontSizePx) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) {
        lines.push(line);
        line = "";
      }
      if (measure(word, fontSizePx) <= maxWidth) {
        line = word;
        continue;
      }
      // Overlong word: break by characters.
      let chunk = "";
      for (const ch of word) {
        if (chunk && measure(chunk + ch, fontSizePx) > maxWidth) {
          lines.push(chunk);
          chunk = ch;
        } else {
          chunk += ch;
        }
      }
      line = chunk;
    }
    if (line) lines.push(line);
  }
  return lines;
}

export type FitInput = {
  text: string;
  measure: Measure;
  /** Width available to the text, in px. */
  width: number;
  /** Height of the original text area, in px. */
  bandHeight: number;
  /** Original font size, in px. */
  fontSizePx: number;
  /** Line height as a multiple of font size. */
  lineHeight: number;
  /** Empty vertical space below the area that the text may grow into, in px. */
  freeBelow: number;
  minScale?: number;
  scaleStep?: number;
};

export type Strategy = "fits" | "shrunk" | "expanded" | "shrunk-expanded";

export type Layout = {
  lines: string[];
  fontSizePx: number;
  scale: number;
  lineHeightPx: number;
  blockHeight: number;
  /** Extra height taken below the original area (0 if none). */
  expandBy: number;
  strategy: Strategy;
};

export type FitResult =
  | { ok: true; layout: Layout }
  | {
      ok: false;
      reason: "collision";
      /** Height the text needs, and the height available, at the minimum size. */
      needed: number;
      available: number;
      /** A shorter text that would fit, to offer the user. */
      suggestion: string;
    };

const EPS = 0.5;

function layoutAt(input: FitInput, scale: number) {
  const fontSizePx = input.fontSizePx * scale;
  const lines = wrapGreedy(input.text, input.width, input.measure, fontSizePx);
  const lineHeightPx = fontSizePx * input.lineHeight;
  return { lines, fontSizePx, lineHeightPx, blockHeight: lines.length * lineHeightPx, scale };
}

/**
 * Fit new text into the old text's area.
 *  1. Shrink the font, never below `minScale` (85%), until it fits the area.
 *  2. Otherwise grow the area downward, as far as the space below is empty,
 *     using the largest font size (>= minScale) that fits.
 *  3. Otherwise report a collision and offer shorter text.
 */
export function fitText(input: FitInput): FitResult {
  const minScale = input.minScale ?? MIN_SCALE;
  const step = input.scaleStep ?? 0.01;
  const scales: number[] = [];
  for (let s = 1; s > minScale + 1e-9; s -= step) scales.push(Math.round(s * 1000) / 1000);
  scales.push(minScale);

  // (1) shrink within the original area
  for (const s of scales) {
    const l = layoutAt(input, s);
    if (l.blockHeight <= input.bandHeight + EPS) {
      return { ok: true, layout: { ...l, expandBy: 0, strategy: s < 1 ? "shrunk" : "fits" } };
    }
  }

  // (2) expand downward into free space
  const room = input.bandHeight + Math.max(0, input.freeBelow);
  for (const s of scales) {
    const l = layoutAt(input, s);
    if (l.blockHeight <= room + EPS) {
      return {
        ok: true,
        layout: {
          ...l,
          expandBy: Math.max(0, l.blockHeight - input.bandHeight),
          strategy: s < 1 ? "shrunk-expanded" : "expanded",
        },
      };
    }
  }

  // (3) collision: suggest the longest prefix that fits at the minimum size
  const min = layoutAt(input, minScale);
  const maxLines = Math.max(1, Math.floor((room + EPS) / min.lineHeightPx));
  const suggestion = min.lines.slice(0, maxLines).join(" ").trim();
  return { ok: false, reason: "collision", needed: min.blockHeight, available: room, suggestion };
}

/** Horizontal frame the text is aligned inside, given where the old text sat in the box. */
export function horizontalFrame(
  align: Align,
  textLeft: number,
  textRight: number,
  boxLeft: number,
  boxRight: number,
): { x: number; width: number } {
  if (align === "left") return { x: textLeft, width: Math.max(1, boxRight - textLeft) };
  if (align === "right") return { x: boxLeft, width: Math.max(1, textRight - boxLeft) };
  const cx = (textLeft + textRight) / 2;
  const half = Math.max(1, Math.min(cx - boxLeft, boxRight - cx));
  return { x: cx - half, width: half * 2 };
}

/** x offset of a line of `lineWidth` inside a frame of `frameWidth`. */
export function alignOffset(align: Align, frameWidth: number, lineWidth: number): number {
  if (align === "center") return (frameWidth - lineWidth) / 2;
  if (align === "right") return frameWidth - lineWidth;
  return 0;
}

/** Y offset of the text block inside the original area: centered when shorter, top when growing. */
export function blockOffsetY(bandHeight: number, blockHeight: number): number {
  return blockHeight < bandHeight ? (bandHeight - blockHeight) / 2 : 0;
}
