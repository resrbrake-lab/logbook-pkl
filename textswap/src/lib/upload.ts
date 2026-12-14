export const ALLOWED_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export type AllowedType = (typeof ALLOWED_TYPES)[number];

export type Plan = "free" | "paid";

const MB = 1024 * 1024;
export const MAX_BYTES: Record<Plan, number> = { free: 3 * MB, paid: 10 * MB };

export type UploadErrorCode = "empty" | "bad_type" | "too_large" | "type_mismatch";

export type UploadCheck =
  | { ok: true; type: AllowedType }
  | { ok: false; code: UploadErrorCode; message: string };

export function isAllowedType(type: string): type is AllowedType {
  return (ALLOWED_TYPES as readonly string[]).includes(type);
}

function fail(code: UploadErrorCode, message: string): UploadCheck {
  return { ok: false, code, message };
}

/** Cheap checks that only need file metadata. */
export function validateUploadMeta(
  meta: { size: number; type: string },
  plan: Plan,
): UploadCheck {
  if (meta.size <= 0) return fail("empty", "That file is empty.");
  if (!isAllowedType(meta.type)) {
    return fail("bad_type", "Use a PNG, JPG or WebP image.");
  }
  const max = MAX_BYTES[plan];
  if (meta.size > max) {
    const limit = max / MB;
    return fail(
      "too_large",
      plan === "free"
        ? `Free uploads are limited to ${limit} MB. Compress the image or upgrade to upload up to ${MAX_BYTES.paid / MB} MB.`
        : `Images are limited to ${limit} MB.`,
    );
  }
  return { ok: true, type: meta.type };
}

/** Detect the real image type from magic bytes. Returns null if unknown. */
export function sniffImageType(bytes: Uint8Array): AllowedType | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.subarray(8, 12)) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

/**
 * Client-side validation for UX only. The server must repeat these checks
 * (Stage 7): never trust the browser.
 */
export async function validateUpload(file: File, plan: Plan): Promise<UploadCheck> {
  const meta = validateUploadMeta(file, plan);
  if (!meta.ok) return meta;
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const real = sniffImageType(head);
  if (real !== meta.type) {
    return fail("type_mismatch", "This file is not a real PNG, JPG or WebP image.");
  }
  return meta;
}
