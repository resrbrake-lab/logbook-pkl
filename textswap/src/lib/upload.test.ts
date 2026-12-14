import { describe, expect, it } from "vitest";
import { MAX_BYTES, sniffImageType, validateUpload, validateUploadMeta } from "./upload";

const MB = 1024 * 1024;
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0];
const JPG = [0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0];
const WEBP = [0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50];

describe("validateUploadMeta", () => {
  it("accepts allowed types within the free limit", () => {
    expect(validateUploadMeta({ size: 1000, type: "image/png" }, "free")).toEqual({
      ok: true,
      type: "image/png",
    });
  });

  it("rejects empty files", () => {
    const r = validateUploadMeta({ size: 0, type: "image/png" }, "free");
    expect(r).toMatchObject({ ok: false, code: "empty" });
  });

  it("rejects unsupported types", () => {
    for (const type of ["image/gif", "application/pdf", "image/svg+xml", ""]) {
      expect(validateUploadMeta({ size: 10, type }, "paid")).toMatchObject({
        ok: false,
        code: "bad_type",
      });
    }
  });

  it("enforces 3 MB for free and 10 MB for paid, inclusive", () => {
    expect(validateUploadMeta({ size: MAX_BYTES.free, type: "image/jpeg" }, "free").ok).toBe(true);
    expect(validateUploadMeta({ size: MAX_BYTES.free + 1, type: "image/jpeg" }, "free")).toMatchObject({
      ok: false,
      code: "too_large",
    });
    expect(validateUploadMeta({ size: 10 * MB, type: "image/webp" }, "paid").ok).toBe(true);
    expect(validateUploadMeta({ size: 10 * MB + 1, type: "image/webp" }, "paid").ok).toBe(false);
  });
});

describe("sniffImageType", () => {
  it("detects png, jpeg, webp", () => {
    expect(sniffImageType(new Uint8Array(PNG))).toBe("image/png");
    expect(sniffImageType(new Uint8Array(JPG))).toBe("image/jpeg");
    expect(sniffImageType(new Uint8Array(WEBP))).toBe("image/webp");
  });

  it("returns null for unknown or short input", () => {
    expect(sniffImageType(new Uint8Array([1, 2, 3]))).toBeNull();
    expect(sniffImageType(new TextEncoder().encode("<svg xmlns='x'></svg>"))).toBeNull();
  });
});

describe("validateUpload", () => {
  it("accepts a file whose bytes match its declared type", async () => {
    const file = new File([new Uint8Array(PNG)], "a.png", { type: "image/png" });
    expect(await validateUpload(file, "free")).toEqual({ ok: true, type: "image/png" });
  });

  it("rejects a renamed non-image", async () => {
    const file = new File(["hello world, not an image"], "evil.png", { type: "image/png" });
    expect(await validateUpload(file, "free")).toMatchObject({
      ok: false,
      code: "type_mismatch",
    });
  });

  it("rejects a mislabeled image (jpeg bytes declared as png)", async () => {
    const file = new File([new Uint8Array(JPG)], "a.png", { type: "image/png" });
    expect(await validateUpload(file, "free")).toMatchObject({ ok: false, code: "type_mismatch" });
  });
});
