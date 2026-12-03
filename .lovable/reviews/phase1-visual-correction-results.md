# Phase 1 visual correction — verification

## Delivered

- Integrated supplied artwork: complete desktop composition with semantic left text wash; complete square mobile composition beside live text. Desktop hero 288–320px; phone hero 210.5–245px in checked languages/widths.
- Computed container confirmed: 16px phone padding, 24px desktop padding, 1280px maximum outer width.
- Homepage-only compact Section variant with green icons. Square category artwork fills its viewport; uploaded overrides still use private MediaImg.
- Compact opt-in homepage shop tiles (horizontal desktop, centered phone); no spotlight stretching or selection changes.
- Product square viewports: zero image/wrapper padding, object-contain, full original proportions, identical card/image/title dimensions. Real kettle, Aptamil and walker inspected individually. Source-photo whitespace and walker background remain untouched, not concealed by cropping.
- Stock indicators above photos, existing hearts, aligned titles/prices/buttons with cart icons; 2/3/4/5-column grid prevents sparse catalog stretching.
- Guest-accessible language dropdown; single-row search swap preserved. Compact bottom-nav labels and active pills preserve original 73px height at zero safe inset and unchanged shared checkout offset tokens.
- Botanical homepage background and compact footer. No new artwork.

## Files

src/routes/index.tsx; src/components/site/artwork.tsx; src/components/site/bits.tsx; src/components/site/cards.tsx; src/components/site/shell.tsx; src/styles.css; src/lib/i18n/dict.ts; AGENTS.md; roadmap.md; this report.

## Checks

- bun run test --maxWorkers=2: exit 0, 63 tests across 10 files, including mock-only POS/stock and browsing pagination coverage.
- Changed-file ESLint: exit 0, zero errors, two existing react-refresh/only-export-components warnings in cards.tsx. Existing hooks and component exports remain together to avoid unrelated restructuring; this affects development refresh, not production behavior.
- git diff --check: exit 0.
- Automatic preview compilation: build OK.
- Playwright: 320/360/390/768/1024/1280/1440px in Myanmar/English; screenshots reviewed against the approved reference. No horizontal overflow or page runtime errors; square category fitting, full hero subjects, consistent product dimensions checked. Guest search swap, language changes, local cart readback and Discover More navigation to real /search verified.
- Browser requests guarded against database writes (existing private-media signed-URL reads allowed); no sales/orders/stock records created.

## Limitations

- Authenticated owner POS/checkout device inspection remains unverified without an owner session. Shared nav dimensions and sticky offsets are unchanged, and existing mock-only POS tests pass; no real transactions submitted.
- No manual production build or TypeScript command executed: environment requires automatic compilation instead. No claim of whole-project lint passing; previously reported generated-file lint debt is outside this visual scope.
- No database, migration, relay, auth, query/loader, business-rule, VPS, deployment or original media changes.
