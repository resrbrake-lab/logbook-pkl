# TextSwap

AI web app that matches the font, color, layout and perspective of text in an image, so you can change the words. Next.js (App Router) + TypeScript + Tailwind v4.

## Status

- [x] Stage 1: home screen (hero, dropzone, demo, how it works, pricing, FAQ, footer, SEO)
- [x] Stage 2: editor, box selection (max 4), free in-browser OCR (Tesseract.js, self-hosted)
- [x] Stage 3: font detection (`/api/analyze`, Claude vision + zod), 198-font Google Fonts catalog, matching, manual override
- [x] Stage 4: `/api/edit` pipeline (wrap, fit, mask, homography warp, inpaint, OCR verify, credits + refund)
- [ ] Stages 5 to 7: export, accounts and payments, abuse prevention

## Run

```bash
npm install
cp .env.example .env.local
npm run dev        # http://localhost:3000
npm run typecheck
npm test
npm run build
npm run verify:fonts   # checks the font catalog against Google Fonts (needs network)
```

## Env variables

| Name | Required | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | no (default `http://localhost:3000`) | Canonical URL, sitemap, Open Graph |
| `ANTHROPIC_API_KEY` | for font detection | Server only. Without it `/api/analyze` returns 503 |
| `ANALYZE_MODEL` | no (default `claude-opus-5-5`) | Vision model. `claude-sonnet-5-5` is about half the price |

| `GEMINI_API_KEY` | for AI background + polish | Server only. Preferred engine when set |
| `OPENAI_API_KEY` | alternative | Used when no Gemini key is set |
| `IMAGE_EDIT_MODEL` | no | Default `gemini-2.5-flash-image` (`gpt-image-2` for OpenAI). Without any key the offline `local` engine is used |
| `EDIT_ENGINE` | no | `gemini`, `openai` or `local` |
| `EDIT_REFINE` | no (default on) | `0` skips the AI polish pass |
| `FONT_CACHE_DIR` | no (default OS temp dir) | Where downloaded Google Fonts TTFs are cached |
| `DEV_CREDITS` | no (default 100) | Starting credits in the in-memory dev ledger (Stage 6 replaces it) |

Later stages add Supabase and payment keys. They stay server-side only.

## Layout

```
src/app          routes, metadata, sitemap, robots, legal pages
src/components   reusable UI (Hero, UploadCard, BeforeAfter, Faq, Pricing, ...)
src/components/editor  SelectionCanvas (pointer events + rAF), SelectionCard, Editor
src/hooks        useImageFile, useAutoGrow
src/lib          site config, upload, selection math, OCR helpers, edit schema (+ tests)
src/lib/edit     edit pipeline: layout (wrap + fit), homography, mask, composite, inpaint, OCR verify
src/app/api/edit POST multipart (image + request JSON), credits reserve/commit/refund
public/samples   sample poster (before / after)
```

## Font detection

Per selection, the browser sends a crop (plus a downscaled copy of the full image for context) to `/api/analyze`. The server validates the files by magic bytes, rate limits (10/min per IP, in memory), asks Claude for strict JSON (structured output + zod), normalizes it, then matches against `src/lib/fonts/catalog.ts`. Commercial fonts map to free look-alikes via an alias table. Low confidence falls back to the closest style and is flagged "Approximate". Font previews load from the Google Fonts CDN.

## OCR

`npm install` runs `scripts/copy-ocr-assets.mjs`, which copies the Tesseract worker, WASM core and English model into `public/tesseract/` (git-ignored, ~15 MB). OCR runs in the browser, nothing is uploaded. Pre-fill quality drops on decorative or very small fonts: users can always type over it.

## Edit pipeline (`/api/edit`)

For each selection the server:

1. Uses the detected style (sent by the browser, or detects it itself) and loads the font as TTF from Google Fonts (host allow-listed, cached on disk).
2. Calibrates the font size so the old text would span its detected width, then wraps the new text greedily to the box width, keeping alignment and line height.
3. Longer text: shrink to 85% of the original, then grow downward only while the space is empty (edge-density check, other selections count as obstacles). Otherwise it stops **before any model call** with a collision message and a shorter text suggestion.
4. Builds a mask = old text area + new text area, works on a small window around it, erases the old text (OpenAI image edit or the offline engine), draws the new text, warps it with a homography for rotation and perspective, optionally polishes it with the image model.
5. Copies back only masked pixels, then checks that every pixel outside the mask is byte-identical.
6. Reads the result back with OCR (un-rotated) and compares it with the requested text. A polish that changes the words is retried up to 2 times, then the plain render is used. If even that fails verification, the edit fails and credits are refunded.

Credits are reserved first, committed on success and refunded on any failure.

`npx tsx scripts/try-edit.mts <outDir>` runs the pipeline on the sample menu without any API key.

## Editor keyboard

Box focused: arrows move (Shift = 5%), Alt + arrows resize, Delete removes.

## Notes

- Upload checks in the browser (type, magic bytes, 3 MB free / 10 MB paid) are UX only. The server must repeat them (Stage 7).
- Pricing and legal text are placeholders.
