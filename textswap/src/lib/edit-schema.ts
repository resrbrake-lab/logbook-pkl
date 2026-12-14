import { z } from "zod";
import { editStyleSchema } from "./edit/style";

export const MAX_TEXT_LEN = 300;
export const MAX_INSTRUCTION_LEN = 500;

const percent = z.number().min(0).max(100);

export const boxSchema = z
  .object({ x: percent, y: percent, w: percent, h: percent })
  .refine((b) => b.x + b.w <= 100.01 && b.y + b.h <= 100.01, "Box must stay inside the image");

export const fontChoiceSchema = z.object({
  family: z.string().trim().min(1).max(80),
  weight: z.number().int().min(100).max(900),
  italic: z.boolean(),
});

export const editRequestSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("boxes"),
    selections: z
      .array(
        z.object({
          box: boxSchema,
          replaceWith: z.string().trim().min(1).max(MAX_TEXT_LEN),
          /** Only present when the user overrode the detected font. */
          font: fontChoiceSchema.optional(),
          /** Detected style from /api/analyze. When absent the server detects it itself. */
          style: editStyleSchema.optional(),
        }),
      )
      .min(1)
      .max(4),
  }),
  z.object({
    mode: z.literal("instruction"),
    instruction: z.string().trim().min(3).max(MAX_INSTRUCTION_LEN),
  }),
]);

export type EditRequest = z.infer<typeof editRequestSchema>;
