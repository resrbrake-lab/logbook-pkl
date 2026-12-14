import { matchFont, type FontMatch } from "@/lib/fonts/match";
import { analyzeQuad, quadToImagePercent, type Quad, type QuadGeometry } from "./quad";
import { parseAnalysis, type Analysis } from "./schema";
import type { CropMeta } from "./prompt";
import type { ImagePart, VisionClient } from "./vision";

export type AnalyzeInput = {
  crop: ImagePart;
  context: ImagePart;
  meta: CropMeta & { naturalWidth: number; naturalHeight: number };
};

export type AnalyzeResult = {
  analysis: Analysis;
  match: FontMatch;
  geometry: QuadGeometry & { imageQuad: Quad };
  /** Estimated font size in pixels of the original image. */
  fontSizePx: number;
};

/** Model call -> strict parse -> catalog match -> geometry. Pure apart from the injected client. */
export async function analyzeSelection(client: VisionClient, input: AnalyzeInput): Promise<AnalyzeResult> {
  const raw = await client.describe({ crop: input.crop, context: input.context, meta: input.meta });
  const analysis = parseAnalysis(raw);

  const match = matchFont({
    candidates: analysis.candidates,
    classification: analysis.classification,
    styleTags: analysis.styleTags,
    weight: analysis.weight,
    italic: analysis.italic,
  });

  const { box, naturalHeight } = input.meta;
  const cropPxH = (box.h / 100) * naturalHeight;
  const geometry = {
    ...analyzeQuad(analysis.quad, (box.w / 100) * input.meta.naturalWidth, cropPxH),
    imageQuad: quadToImagePercent(analysis.quad, box),
  };

  return {
    analysis,
    match,
    geometry,
    fontSizePx: Math.round(analysis.fontSizeRatio * cropPxH),
  };
}
