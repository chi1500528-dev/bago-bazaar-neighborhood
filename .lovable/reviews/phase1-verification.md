# Approved artwork Phase 1 — implementation report

## Implemented

- Exact approved botanical palette and local Figtree/Noto Sans Myanmar typography.
- Supplied header/compact/footer branding and favicons. Existing Apple touch icon, native assets, merchant logos and receipt settings preserved.
- Full-width desktop 8:3 hero and dedicated square mobile hero, with separate live bilingual text/actions and native picture selection.
- Homepage-only decorative background, responsive categories, active campaigns from existing queries, up to eight non-food and four food shops, unique creation-date-selected New Arrivals.
- Discover More opens the existing catalog browser with its real filters, sorting, pagination and cart/wishlist actions; no replacement with a nonfunctional label.
- Guest-accessible language controls and mobile Help/Contact/Terms/Privacy links outside the Account auth gate. Desktop footer retained; large footer hidden on phones.
- Central artwork roles and backward-compatible categoryImage variants; existing categories.image_url is selected through the same cached query and rendered via signed private media, with bundled fallback artwork. No added requests or database columns.

## Files

Modified: `src/styles.css`, `src/routes/__root.tsx`, `src/routes/auth.tsx` (logo only), `src/routes/index.tsx`, `src/routes/categories.tsx`, `src/components/site/bits.tsx`, `src/components/site/cards.tsx`, `src/components/site/shell.tsx`, `src/lib/category-images.ts`, `src/lib/queries.ts` (existing image field only), `src/lib/i18n/dict.ts`, `AGENTS.md`, `roadmap.md`.

Added: `src/lib/branding-assets.ts`, `src/lib/domain/home.ts`, `src/components/site/artwork.tsx`, `src/test/home.test.ts`, `src/test/browsing.test.tsx`, this report.

## Artwork

Same-origin files under `/bago-assets/brand/` (header-410/820.webp, approved app-icon-512.png for compact branding, supplied ICO/32/48 favicons), `/bago-assets/hero/` (desktop-1280/1920.webp, mobile-720/1080.webp), `/bago-assets/backgrounds/` (marketplace-768/1600.webp), and `/bago-assets/categories/` (existing slugs, 384/768/square-512 variants). Promotional artwork is centrally catalogued for later use but not used to fabricate campaigns. Current campaigns retain their actual uploaded images.

## Verification

- `bun run test --maxWorkers=2`: exit 0, 63 tests across 10 files pass.
- `bun run lint`: exit 1, 1,203 errors and 17 warnings, identical to the pre-edit baseline. Errors are pre-existing Prettier formatting in untouched generated Supabase files; warnings concern development Fast Refresh exports. No lint rule was disabled.
- ESLint on all changed TypeScript files: exit 0; two existing Fast Refresh warnings in cards.tsx.
- Preview automatic compilation: latest entry reports build OK.
- `bun x tsc --noEmit` and `NITRO_PRESET=node-server bun run build`: not run because environment instructions prohibit manual project type checks/builds and require automatic harness checks. Exact node-server production compatibility remains unverified; no deployment configuration was changed to work around this restriction.
- Playwright: home at 320/360/390/768/1280px in both languages; no overflow/runtime errors; only one corresponding mobile/desktop hero downloaded. Real search sorting and add-to-local-cart/read-back verified at 390/1280px. Public utilities, sign-in branding, and mobile search swap verified without signing in. Pagination verified by an isolated test because the live catalog currently has only three products, not enough for a second page.

## Safety

No SQL, migrations, production data, server/proxy/auth/POS logic, RLS/security policies, VPS configuration, deployment workflow, native settings or receipt settings were changed. No real orders, POS sales or stock transactions were submitted. Browser verification intercepted non-read requests except signed-media resolution; no transaction writes were attempted. Nothing was published or deployed.
