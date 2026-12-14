import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { extractImage, GeminiEditor, GeminiError, planSize, type FetchLike } from "./gemini-editor";
import { createRaster } from "./raster";

describe("extractImage", () => {
  it("reads camelCase and snake_case inline data", () => {
    const b64 = Buffer.from("abc").toString("base64");
    expect(extractImage({ candidates: [{ content: { parts: [{ text: "ok" }, { inlineData: { data: b64 } }] } }] }).toString()).toBe("abc");
    expect(extractImage({ candidates: [{ content: { parts: [{ inline_data: { data: b64 } }] } }] }).toString()).toBe("abc");
  });
  it("explains blocks and empty answers", () => {
    expect(() => extractImage({ promptFeedback: { blockReason: "SAFETY" } })).toThrow(/SAFETY/);
    expect(() => extractImage({ candidates: [{ content: { parts: [{ text: "sorry" }] }, finishReason: "IMAGE_SAFETY" }] })).toThrow(/IMAGE_SAFETY/);
    expect(() => extractImage({})).toThrow(GeminiError);
  });
});

describe("planSize", () => {
  it("caps the long edge at 1024 and keeps aspect", () => {
    expect(planSize(2048, 1024)).toEqual({ w: 1024, h: 512 });
  });
  it("upscales tiny windows at most 2x", () => {
    expect(planSize(100, 50)).toEqual({ w: 200, h: 100 });
  });
});

describe("GeminiEditor", () => {
  const win = createRaster(60, 30, 128);
  const mask = new Uint8Array(60 * 30).fill(255);

  async function reply(w: number, h: number) {
    const out = await sharp({ create: { width: w, height: h, channels: 3, background: "#336699" } }).png().toBuffer();
    return { candidates: [{ content: { parts: [{ inlineData: { data: out.toString("base64") } }] } }] };
  }

  it("sends image, mask and prompt with the key header, and returns a window-sized raster", async () => {
    let seen: { url: string; headers: Record<string, string>; body: any } | null = null;
    const fetchFn: FetchLike = async (url, init) => {
      seen = { url, headers: init.headers, body: JSON.parse(init.body) };
      return { ok: true, status: 200, json: async () => reply(120, 60) };
    };
    const out = await new GeminiEditor("k", "gemini-test", fetchFn).erase({ window: win, mask });
    expect(out.width).toBe(60);
    expect(out.height).toBe(30);
    expect(seen!.url).toContain("models/gemini-test:generateContent");
    expect(seen!.headers["x-goog-api-key"]).toBe("k");
    expect(seen!.url).not.toContain("key=");
    const parts = seen!.body.contents[0].parts;
    expect(parts).toHaveLength(3);
    expect(parts[0].text).toMatch(/Remove all lettering/);
    expect(seen!.body.generationConfig.responseModalities).toEqual(["IMAGE"]);
  });

  it("surfaces API errors", async () => {
    const fetchFn: FetchLike = async () => ({ ok: false, status: 429, json: async () => ({ error: { message: "quota" } }) });
    await expect(new GeminiEditor("k", "m", fetchFn).erase({ window: win, mask })).rejects.toThrow(/429.*quota/);
  });

  it("rejects an answer whose framing changed", async () => {
    const fetchFn: FetchLike = async () => ({ ok: true, status: 200, json: async () => reply(100, 100) });
    await expect(new GeminiEditor("k", "m", fetchFn).erase({ window: win, mask })).rejects.toThrow(/framing/);
  });

  it("puts the expected words in the polish prompt", async () => {
    let text = "";
    const fetchFn: FetchLike = async (_u, init) => {
      text = JSON.parse(init.body).contents[0].parts[0].text;
      return { ok: true, status: 200, json: async () => reply(120, 60) };
    };
    await new GeminiEditor("k", "m", fetchFn).refine!({ window: win, mask, lines: ["SATURDAY", "BRUNCH"], attempt: 0 });
    expect(text).toContain("SATURDAY / BRUNCH");
  });
});
