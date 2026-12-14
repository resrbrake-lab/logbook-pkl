import { pushPullInpaint } from "./inpaint-local";
import type { Raster } from "./raster";

/**
 * Whatever fills in the background and (optionally) polishes the composite.
 * Both calls work on a small window around the edit, never the whole image,
 * and the pipeline only ever copies back pixels inside the mask.
 */
export interface ImageEditor {
  readonly name: string;
  /** `basic` = deterministic fill, no model. `ai` = image model. Shown to the user. */
  readonly quality: "basic" | "ai";
  /** Remove text under `mask` (255 = editable) and fill with matching background. */
  erase(args: { window: Raster; mask: Uint8Array; seed: number }): Promise<Raster>;
  /**
   * Make the drawn text look printed on the surface (light, shadow, texture).
   * Optional. Must not change the words.
   */
  refine?(args: { window: Raster; mask: Uint8Array; lines: string[]; attempt: number }): Promise<Raster>;
}

/** Deterministic, offline. Good for flat colors and gradients; cannot rebuild texture. */
export class LocalEditor implements ImageEditor {
  readonly name = "local";
  readonly quality = "basic" as const;
  async erase({ window, mask, seed }: { window: Raster; mask: Uint8Array; seed: number }) {
    return pushPullInpaint(window, mask, seed);
  }
}
