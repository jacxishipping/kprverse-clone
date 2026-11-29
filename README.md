# KPRverse clone

A self-contained static mirror of https://kprverse.com (Nuxt.js site).

- `public/` — the full static site: 10 pages, all `_nuxt` JS/CSS chunks, fonts, images, video, audio, 3D assets (ktx2/glb), sound effects, and external CDN assets localized under `_assets/`.
- `server.js` — zero-dependency static server with `.html` + directory resolution and query-string stripping. `node server.js` → http://localhost:3000
- `verify.js` — checks every page + local asset reference returns 200.
- `localize-assets.js`, `fetch-missing-chunks.js`, `fetch-js-assets.js`, `capture-and-fetch.js` — tooling used to build the mirror.

## Run

```sh
node server.js        # serve on :3000 (PORT env to override)
node verify.js        # sanity check
```

Pages: `/`, `/about`, `/gallery`, `/journal`, `/media`, `/protocol`,
`/journal/our-origin-story`, `/legal/legal-license`, `/legal/privacy-policy`, `/legal/terms-of-service`.

All visual assets (incl. Google Fonts, Storyblok CDN media, 3D textures/models, sound effects)
are served locally. A few non-visual runtime integrations still call external services when online
(Storyblok bridge script, KPR wallet widget on CloudFront, blockchain RPC, analytics).

## Deploy on Vercel

`vercel.json` sets `framework: null`, `cleanUrls`, `trailingSlash: false`. The static
site lives in **`public/`**, which Vercel serves as the output directory by default
(`public` is auto-detected; `.vercelignore` excludes the build tooling + docs).
Push to your Git-connected Vercel project (or `npx vercel --prod`). 
