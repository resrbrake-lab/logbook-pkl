# TextSwap

AI web app that matches the font, color, layout and perspective of text in an image, so you can change the words. Next.js (App Router) + TypeScript + Tailwind v4.

## Status

- [x] Stage 1: home screen (hero, dropzone, demo, how it works, pricing, FAQ, footer, SEO)
- [ ] Stage 2: editor with box selection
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
src/lib          site config, upload validation (+ tests)
public/samples   sample poster (before / after)
```

## Notes

- Upload checks in the browser (type, magic bytes, 3 MB free / 10 MB paid) are UX only. The server must repeat them (Stage 7).
- Pricing and legal text are placeholders.
