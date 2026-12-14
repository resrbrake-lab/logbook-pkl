import { beforeEach, describe, expect, it, vi } from "vitest";
import { __resetRateLimit } from "@/lib/rate-limit";

const describe_ = vi.fn();
vi.mock("@/lib/analysis/server", () => ({ getVisionClient: () => ({ describe: describe_ }) }));

import { VisionUnavailableError } from "@/lib/analysis/vision";
import { POST } from "./route";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const meta = {
  box: { x: 10, y: 20, w: 50, h: 10 },
  naturalWidth: 800,
  naturalHeight: 1000,
  cropWidth: 400,
  cropHeight: 100,
};
const wire = {
  text: "HELLO",
  line_count: 1,
  font_candidates: [{ name: "Inter", confidence: 0.9 }],
  classification: "sans",
  style_tags: [],
  weight: 400,
  italic: false,
  all_caps: true,
  letter_spacing_em: 0,
  line_height: 1.2,
  font_size_ratio: 0.6,
  text_color: "#000",
  background_color: "#fff",
  alignment: "left",
  quad: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ],
};

function req(parts: Partial<{ crop: BlobPart; context: BlobPart; meta: string }> = {}, headers: Record<string, string> = {}) {
  const fd = new FormData();
  fd.set("crop", new File([parts.crop ?? PNG], "c.jpg", { type: "image/jpeg" }));
  fd.set("context", new File([parts.context ?? PNG], "x.jpg", { type: "image/jpeg" }));
  fd.set("meta", parts.meta ?? JSON.stringify(meta));
  return new Request("http://localhost/api/analyze", { method: "POST", body: fd, headers });
}

beforeEach(() => {
  __resetRateLimit();
  describe_.mockReset();
});

describe("POST /api/analyze", () => {
  it("returns analysis and font match", async () => {
    describe_.mockResolvedValue(JSON.stringify(wire));
    const res = await POST(req());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.match.family).toBe("Inter");
    expect(body.analysis.text).toBe("HELLO");
    // The image type sent to the model comes from the bytes (png), not the declared jpeg.
    expect(describe_.mock.calls[0]![0].crop.type).toBe("image/png");
  });

  it("rejects non-images by magic bytes", async () => {
    const res = await POST(req({ crop: "plain text, not an image" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("invalid_image");
    expect(describe_).not.toHaveBeenCalled();
  });

  it("rejects bad meta", async () => {
    const res = await POST(req({ meta: JSON.stringify({ ...meta, box: { x: 90, y: 0, w: 50, h: 5 } }) }));
    expect(res.status).toBe(400);
  });

  it("rejects oversized bodies early", async () => {
    const res = await POST(req({}, { "content-length": "99999999" }));
    expect(res.status).toBe(413);
  });

  it("maps a missing API key to 503", async () => {
    describe_.mockRejectedValue(new VisionUnavailableError());
    const res = await POST(req());
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("analysis_unavailable");
  });

  it("maps junk model output to 502", async () => {
    describe_.mockResolvedValue("I cannot help with that");
    const res = await POST(req());
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe("bad_analysis");
  });

  it("rate limits per client after 10 requests a minute", async () => {
    describe_.mockResolvedValue(JSON.stringify(wire));
    for (let i = 0; i < 10; i++) expect((await POST(req({}, { "x-forwarded-for": "1.2.3.4" }))).status).toBe(200);
    const res = await POST(req({}, { "x-forwarded-for": "1.2.3.4" }));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBeTruthy();
    expect((await POST(req({}, { "x-forwarded-for": "9.9.9.9" }))).status).toBe(200);
  });
});
