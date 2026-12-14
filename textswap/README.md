# TextSwap

AI web app that matches the font, color, layout and perspective of text in an image, so you can change the words. Next.js (App Router) + TypeScript + Tailwind v4.

## Status

- [x] Stage 1: home screen (hero, dropzone, demo, how it works, pricing, FAQ, footer, SEO)
- [x] Stage 2: editor, box selection (max 4), free in-browser OCR (Tesseract.js, self-hosted)
- [x] Stage 3: font detection (`/api/analyze`, Claude vision + zod), 198-font Google Fonts catalog, matching, manual override
- [ ] Stages 4 to 7: edit pipeline, export, accounts and credits, abuse prevention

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

Later stages add Supabase, vision/image-model and payment keys. They stay server-side only.

## Layout

```
src/app          routes, metadata, sitemap, robots, legal pages
src/components   reusable UI (Hero, UploadCard, BeforeAfter, Faq, Pricing, ...)
src/components/editor  SelectionCanvas (pointer events + rAF), SelectionCard, Editor
src/hooks        useImageFile, useAutoGrow
src/lib          site config, upload, selection math, OCR helpers, edit schema (+ tests)
src/app/api/edit  Stage 2 stub: validates the request, returns 501
public/samples   sample poster (before / after)
```

## Font detection

Per selection, the browser sends a crop (plus a downscaled copy of the full image for context) to `/api/analyze`. The server validates the files by magic bytes, rate limits (10/min per IP, in memory), asks Claude for strict JSON (structured output + zod), normalizes it, then matches against `src/lib/fonts/catalog.ts`. Commercial fonts map to free look-alikes via an alias table. Low confidence falls back to the closest style and is flagged "Approximate". Font previews load from the Google Fonts CDN.

## OCR

`npm install` runs `scripts/copy-ocr-assets.mjs`, which copies the Tesseract worker, WASM core and English model into `public/tesseract/` (git-ignored, ~15 MB). OCR runs in the browser, nothing is uploaded. Pre-fill quality drops on decorative or very small fonts: users can always type over it.

## Editor keyboard

Box focused: arrows move (Shift = 5%), Alt + arrows resize, Delete removes.

## Notes

- Upload checks in the browser (type, magic bytes, 3 MB free / 10 MB paid) are UX only. The server must repeat them (Stage 7).
- Pricing and legal text are placeholders.
