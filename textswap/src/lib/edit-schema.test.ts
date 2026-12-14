import { describe, expect, it } from "vitest";
import { editRequestSchema } from "./edit-schema";

const box = { x: 10, y: 10, w: 50, h: 10 };

describe("editRequestSchema", () => {
  it("accepts box edits", () => {
    const r = editRequestSchema.safeParse({ mode: "boxes", selections: [{ box, replaceWith: " Hello " }] });
    expect(r.success).toBe(true);
    if (r.success && r.data.mode === "boxes") expect(r.data.selections[0]?.replaceWith).toBe("Hello");
  });
  it("accepts an optional font override and rejects a bad weight", () => {
    const ok = editRequestSchema.safeParse({
      mode: "boxes",
      selections: [{ box, replaceWith: "Hi", font: { family: "Lora", weight: 700, italic: false } }],
    });
    expect(ok.success).toBe(true);
    const bad = editRequestSchema.safeParse({
      mode: "boxes",
      selections: [{ box, replaceWith: "Hi", font: { family: "Lora", weight: 750.5, italic: false } }],
    });
    expect(bad.success).toBe(false);
  });
  it("accepts instruction edits", () => {
    expect(editRequestSchema.safeParse({ mode: "instruction", instruction: "Change Sunday to Saturday" }).success).toBe(true);
  });
  it("rejects empty text, too many boxes, and out-of-image boxes", () => {
    expect(editRequestSchema.safeParse({ mode: "boxes", selections: [{ box, replaceWith: "  " }] }).success).toBe(false);
    expect(
      editRequestSchema.safeParse({ mode: "boxes", selections: Array(5).fill({ box, replaceWith: "a" }) }).success,
    ).toBe(false);
    expect(
      editRequestSchema.safeParse({ mode: "boxes", selections: [{ box: { x: 80, y: 0, w: 40, h: 5 }, replaceWith: "a" }] }).success,
    ).toBe(false);
  });
  it("rejects unknown modes and short instructions", () => {
    expect(editRequestSchema.safeParse({ mode: "x" }).success).toBe(false);
    expect(editRequestSchema.safeParse({ mode: "instruction", instruction: "a" }).success).toBe(false);
  });
});
