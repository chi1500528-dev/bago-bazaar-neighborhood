# Final global visual verification

Approved visual-only correction, 2026-12-03. Shopping behavior from `9b4c0b1` retained.

## Changes

- Central semantic palette with separate primary, hover, heading, price and forest/footer roles; dark-mode overrides retained.
- Bundled genuine 700 weights for Figtree, Noto Sans Myanmar and Fraunces. Myanmar headings no longer force 600. English banner uses Fraunces; general English text uses Figtree.
- Static integrated banner with existing desktop/mobile artwork and responsive sources; no added slides, controls or benefit cards.
- Compact horizontal homepage shop cards, stronger product typography and price hierarchy, side rail arrows visible only when overflowing.
- No domain rules, queries, authentication, relay, storage authorization, SQL, production data or deployment changes.

## Verification

- Vitest: 10 test files, 65 tests pass, including catalog pagination, cancellable mobile filters, mock-only POS/stock and business rules.
- Edited TSX lint: zero errors, three pre-existing Fast Refresh warnings (two in cards, one in button). CSS has no ESLint configuration; preview compiler validates it.
- `git diff --check` passes. Automatic preview compilation reports build OK.
- 70 fresh screenshots reviewed: Home, Categories, Search, real Shop and real Product pages, Myanmar and English, at 320/360/390/768/1024/1280/1440px. No horizontal page overflow, runtime exceptions or failed rendered images. Private media signing reads were allowed; database/transaction writes blocked.
- Desktop computed heading: 36px/700, color #00451C; section heading: 24px/700; card title: 16px/700; card price: 20px/700, #005D20. Primary button #006B2D, hover #005022; footer #104B32. Category heading-to-rail spacing: 12px; desktop homepage shop tile: 288 × 126px.
- Banner heights: Myanmar 251/224/224/288/304/304/304px and English 254/254/226/294/309/304/304px at the seven widths. Narrow screens grow naturally rather than clip text. Supplied desktop artwork already crops the woman's face; no additional subject was invented.
- Mobile filter cancellation/apply, shop search, local cart readback and desktop rail scrolling passed. No order, sale, stock receipt, account or message created.
- Dark-mode product card and heading/background contrast inspected. Bundled local fonts verified with network disabled after cache warmup; this verifies no external font dependency, not cold offline navigation.

## Limits

Manual TypeScript and production/Nitro builds were not run: environment policy requires automatic build/type checks. Production-target compatibility is not claimed from preview compilation alone. Signed-in wishlist/messaging and merchant/admin device checks remain outside this visual-only verification; no real transactions were submitted.
