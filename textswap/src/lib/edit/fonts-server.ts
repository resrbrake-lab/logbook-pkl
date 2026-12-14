import { GlobalFonts } from "@napi-rs/canvas";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { getFont } from "@/lib/fonts/catalog";
import { googleFontsUrl } from "@/lib/fonts/google";

/** Only these hosts may serve font binaries (SSRF guard: the URL comes from a CSS response). */
const FONT_HOSTS = new Set(["fonts.gstatic.com"]);
/** An old user agent makes Google Fonts return one static TTF per weight. */
const CSS_USER_AGENT = "Mozilla/4.0";
const MAX_FONT_BYTES = 3_000_000;

export function isAllowedFontUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && FONT_HOSTS.has(u.hostname);
  } catch {
    return false;
  }
}

/** First `url(...)` in a Google Fonts CSS response, or null. */
export function parseFontUrl(css: string): string | null {
  const m = /src:\s*url\(\s*['"]?([^'")\s]+)['"]?\s*\)/i.exec(css);
  return m?.[1] ?? null;
}

export const fontAlias = (family: string, weight: number, italic: boolean) => `ts-${family}-${weight}${italic ? "i" : ""}`;

export type FontRequest = { family: string; weight: number; italic: boolean };

const registered = new Map<string, Promise<string>>();

const cacheDir = () => process.env.FONT_CACHE_DIR || path.join(tmpdir(), "textswap-fonts");

async function fetchBytes(url: string, init?: RequestInit): Promise<Uint8Array> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Font download failed (${res.status})`);
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.byteLength > MAX_FONT_BYTES) throw new Error("Font file is unexpectedly large");
  return buf;
}

/**
 * Make a catalog font usable by the canvas. Returns the alias to put in
 * `ctx.font`. Downloads once, then reuses the disk cache. A real italic is
 * requested only when the family ships one; otherwise the caller skews.
 */
export function ensureFont(req: FontRequest): Promise<string> {
  const entry = getFont(req.family);
  if (!entry) return Promise.reject(new Error(`Unknown font family: ${req.family}`));
  const useItalic = req.italic && entry.italic;
  const alias = fontAlias(entry.family, req.weight, useItalic);

  let p = registered.get(alias);
  if (!p) {
    p = (async () => {
      const file = path.join(cacheDir(), `${alias.replace(/[^a-z0-9._-]/gi, "_")}.ttf`);
      let bytes: Uint8Array | null = null;
      try {
        bytes = await readFile(file);
      } catch {
        /* not cached yet */
      }
      if (!bytes) {
        const cssUrl = googleFontsUrl(entry, [{ weight: req.weight, italic: useItalic }]);
        const css = new TextDecoder().decode(await fetchBytes(cssUrl, { headers: { "User-Agent": CSS_USER_AGENT } }));
        const url = parseFontUrl(css);
        if (!url || !isAllowedFontUrl(url)) throw new Error("Font source was not recognised");
        bytes = await fetchBytes(url);
        await mkdir(cacheDir(), { recursive: true });
        await writeFile(file, bytes);
      }
      if (!GlobalFonts.register(Buffer.from(bytes), alias)) throw new Error("Font could not be loaded");
      return alias;
    })();
    p.catch(() => registered.delete(alias)); // allow a retry after a network failure
    registered.set(alias, p);
  }
  return p;
}
