import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { SYSTEM_PROMPT, userInstruction, type CropMeta } from "./prompt";
import { wireSchema } from "./schema";

export type ImageType = "image/jpeg" | "image/png" | "image/webp";
export type ImagePart = { base64: string; type: ImageType };

export type VisionRequest = { crop: ImagePart; context: ImagePart; meta: CropMeta };

/** Anything that turns a crop + context into the model's raw JSON text. Injected in tests. */
export interface VisionClient {
  describe(req: VisionRequest): Promise<string>;
}

export class VisionUnavailableError extends Error {
  constructor(message = "Font analysis is not configured on this server.") {
    super(message);
    this.name = "VisionUnavailableError";
  }
}
export class VisionRefusedError extends Error {
  constructor(message = "The model declined to analyze this image.") {
    super(message);
    this.name = "VisionRefusedError";
  }
}
export class VisionRateLimitedError extends Error {
  constructor(message = "The analysis service is busy. Try again shortly.") {
    super(message);
    this.name = "VisionRateLimitedError";
  }
}
export class VisionError extends Error {
  constructor(message = "The analysis service failed.") {
    super(message);
    this.name = "VisionError";
  }
}

export const DEFAULT_MODEL = "claude-opus-5-5";

/** Anthropic-backed client. The API key is read from ANTHROPIC_API_KEY on the server only. */
export function createAnthropicVision(env: { apiKey?: string; model?: string } = {}): VisionClient {
  const apiKey = env.apiKey ?? process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new VisionUnavailableError();
  const model = env.model ?? process.env.ANALYZE_MODEL ?? DEFAULT_MODEL;
  const client = new Anthropic({ apiKey, maxRetries: 2, timeout: 90_000 });

  return {
    async describe({ crop, context, meta }) {
      try {
        const response = await client.messages.create({
          model,
          max_tokens: 8000,
          system: SYSTEM_PROMPT,
          output_config: { effort: "medium", format: zodOutputFormat(wireSchema) },
          messages: [
            {
              role: "user",
              content: [
                { type: "image", source: { type: "base64", media_type: context.type, data: context.base64 } },
                { type: "image", source: { type: "base64", media_type: crop.type, data: crop.base64 } },
                { type: "text", text: userInstruction(meta) },
              ],
            },
          ],
        });

        if (response.stop_reason === "refusal") throw new VisionRefusedError();
        if (response.stop_reason === "max_tokens") throw new VisionError("The analysis was cut off. Try a smaller selection.");
        const text = response.content.find((b) => b.type === "text");
        if (!text || text.type !== "text") throw new VisionError("The model returned no text.");
        return text.text;
      } catch (err) {
        if (err instanceof VisionRefusedError || err instanceof VisionError) throw err;
        if (err instanceof Anthropic.RateLimitError) throw new VisionRateLimitedError();
        if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
          throw new VisionUnavailableError("Font analysis credentials are invalid.");
        }
        if (err instanceof Anthropic.APIError) throw new VisionError(`The analysis service returned an error (${err.status}).`);
        throw new VisionError();
      }
    },
  };
}
