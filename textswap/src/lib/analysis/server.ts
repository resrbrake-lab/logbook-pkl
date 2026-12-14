import { createAnthropicVision, type VisionClient } from "./vision";

let cached: VisionClient | null = null;

/** Lazy singleton so a missing key only fails the analyze route, not the whole app. */
export function getVisionClient(): VisionClient {
  cached ??= createAnthropicVision();
  return cached;
}
