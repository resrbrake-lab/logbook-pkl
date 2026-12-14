# TextSwap

AI web app that matches the font, color, layout and perspective of text in an image, so you can change the words. Next.js (App Router) + TypeScript + Tailwind v4.

## Status

- [x] Stage 1: home screen (hero, dropzone, demo, how it works, pricing, FAQ, footer, SEO)
- [x] Stage 2: editor, box selection (max 4), free in-browser OCR (Tesseract.js, self-hosted)
- [ ] Stages 3 to 7: font analysis, edit pipeline, export, accounts and credits, abuse prevention

## Run

```bash
npm install
cp .env.example .env.local
npm run dev        # http://localhost:3000
npm run typecheck
npm test
npm run build
```

## Env variables

| Name | Required | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | no (default `http://localhost:3000`) | Canonical URL, sitemap, Open Graph |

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

## OCR

`npm install` runs `scripts/copy-ocr-assets.mjs`, which copies the Tesseract worker, WASM core and English model into `public/tesseract/` (git-ignored, ~15 MB). OCR runs in the browser, nothing is uploaded. Pre-fill quality drops on decorative or very small fonts: users can always type over it.

## Editor keyboard

Box focused: arrows move (Shift = 5%), Alt + arrows resize, Delete removes.

## Notes

- Upload checks in the browser (type, magic bytes, 3 MB free / 10 MB paid) are UX only. The server must repeat them (Stage 7).
- Pricing and legal text are placeholders.
