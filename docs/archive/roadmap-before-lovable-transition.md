# Roadmap

## Customer Shopping & Account (approved 2026-12-03)

- [x] Homepage scenery/background/footer; shared desktop account navigation.
- [x] Wishlist, cart, expandable checkout, auth/recovery, addresses, paginated order history and customer details.
- [x] Mock-only mutation checks; 73 tests pass, changed-file lint clean, automatic preview compilation OK. Captured 140 bilingual screenshots at seven widths with no horizontal overflow; no production writes or deployment.
- Verification details: `docs/customer-shopping-verification.md`. Real signed-in customer checks cannot run because this user-managed Supabase project cannot mint a preview session; isolated mocked customer checks passed. Manual TypeScript/production builds remain unavailable under environment policy.

## Final global visual correction (approved 2026-12-03)

- [x] Approved semantic palette and genuine local bold typography; unified static hero using existing responsive artwork.
- [x] Remove standalone rail control rows; compact horizontal featured shops; stronger product cards and detail prices.
- [x] 65 tests pass; changed-file lint has zero errors and three existing Fast Refresh warnings. Reviewed 70 bilingual screenshots across five storefront pages at seven approved widths; no page overflow, failed images or runtime errors. Computed colors, local bold fonts, dark mode, filters, rail scrolling and local cart readback verified without transaction writes.
- Verification details: `docs/global-visual-verification.md`. Automatic preview compilation reports build OK; manual TypeScript/production builds are prohibited in this environment and remain unverified. No production writes or deployment.

## Customer Storefront & Shopping Discovery (approved 2026-12-03)

- [x] Shared cards, integrated homepage, landscape desktop / compact mobile categories, category landing.
- [x] Public browsing without township conditions; draft/apply/cancel mobile filters; full-catalog shop browsing with deterministic pagination.
- [x] Product gallery and purchase presentation; bilingual visual checks at 320/360/390/768/1024/1280/1440px; 65 automated tests pass and changed-file lint has zero errors (two existing Fast Refresh warnings).
- Verification details and limitations: `docs/storefront-verification.md`. Production TypeScript/Nitro commands not executed; automatic preview checks report build OK.
- Deferred backend: effective selling-price sorting/filtering and accurate full-catalog On Sale filtering (no migrations in this package).
- Future packages retained: Bago merchants / nationwide Myanmar customers; individual shop approval; merchant-controlled COD/direct transfers and payment verification; merchant-confirmed delivery fees; simplified delivery/pickup statuses; merchant chat management; combined online/POS reports; POS/inventory enhancements; Admin Appearance Management; VPS/app performance. No implementation in this package.

## Current state

### Messaging read state

- [ ] Verify authenticated execution of the existing messaging policy helpers in isolated Supabase before release. A fresh generic PostgreSQL replay of the tracked migrations lacked the helper privileges used by the conversation policies. The browser fixture and the disposable database test with those fixture privileges exercise the application flow and the existing policies.
- [ ] Review a server-authoritative read cursor with both timestamp and message ID if per-message unread state is needed for messages with the exact same timestamp. The current repair keeps the existing timestamp columns and advances them only through the newest message visible in the thread.

### Phase 7 reviewed backend work

- [ ] Design and review a separate, administrator-controlled product moderation state. The current customer visibility switch edits the existing product flag, which merchants can also change.
- [ ] Review persistent shop decision history and an order action reason field before adding either to the production database. The current order confirmation uses the existing status RPC and stock ledger.

### Phase 6 CSV production release blockers

- [ ] Make pending CSV stock recovery survive closing the import result or refreshing the browser. Persist the original stock intent and idempotency key before submission, scope it to the authenticated account and shop, and verify recovery never repeats saved metadata or product inserts.
- [ ] Make the CSV expected-stock check and adjustment atomic in the database. Keep the stock ledger and idempotency checks in the same transaction and test against concurrent POS and online orders in an isolated database before release.

- [x] Milestone 1 — product onboarding (SKU/barcode, validation, draft description, CSV import + safe re-import, import history, template picker) and latest CSV safety fixes: implemented.
  - [ ] Owner testing in Preview — pending.
- [ ] Starter catalog / template content — waiting for review by local Burmese-speaking shop owners. Not seeded.
- [x] Milestone 2 — small in-store POS and shared stock ledger: code implemented; database objects are present in Supabase.
  - [ ] Signed-in end-to-end testing — pending.
  - [x] VPS deployment — done (VPS updated).

- [x] Owner daily overview: separate In-store / Online today cards (Yangon day), low-stock filter, order status filters.
  - [ ] Signed-in owner check in Preview — pending (owner).
- Delivery fee stays 0 on shop save (owner decision).

- [x] Phase 3 (approved, built and live on the VPS): stock receiving, corrections, cost snapshots, profit report.
  - [x] Pure rules + tests.
  - [x] Database Part A applied (approved).
  - [x] Screens: Receive stock, Correct count, Set cost, profit section in Reports; CSV stock changes use corrections.
  - [ ] Signed-in owner check in Preview — pending (owner).
  - [x] Part B stock-typing block — applied 2026-11-19 after the VPS was updated (owner approved).

## Future candidates (not approved for build)

Phase 4 is a future candidate to validate with Bago shop owners first. It is not current build approval and has no dates. (Phase 3 is done — see above.)

### Phase 4 — Shop team and optional device support

- Staff accounts with a small set of roles and owner-controlled permissions, if shops ask for them.
- Returns/exchanges with item-level quantities and explicit restock/refund handling; no payment processing unless a supported provider is chosen.
- Printer/scanner compatibility based on devices shop owners actually use; browser printing and keyboard-emulating scanners remain the baseline.
- Offline selling considered only after measuring need and defining conflict-safe stock sync.
- Not committed: offline mode, cash drawer hardware, payment gateway integration.

## UI/UX polish (approved 2026-11-26)

- [x] Part 3: merchant workspace (tab bar, default Sell tab, Today strip, POS layout + mobile bar above BottomNav, products list, reports/settings)
- [x] Part 1: shared look (tokens, radii, footer language switch, tabular numbers)
- [x] Part 2: storefront (home, cards, categories, product, shop)

- [ ] Signed-in owner screen check — blocked: this user-managed Supabase project cannot mint a preview session; isolated POS/stock validation tests pass without writes.

- [x] Storefront checked at 360/390/1280px in both languages: home, categories, real product/shop pages and cart; no page overflow or browser errors.
- [x] Tests: 56 pass; preview compilation reports build OK.
- [ ] Whole-project lint — blocked by 1,172 existing Prettier errors in protected generated Supabase files; those files remain untouched (17 Fast Refresh warnings).

## Approved artwork Phase 1 (2026-12-03)

- [x] Shared botanical tokens, supplied logos/favicon and centrally organized artwork.
- [x] Homepage full-composition hero, categories, campaigns, existing shop allocations and unique New Arrivals.
- [x] Preserve real paginated Discover More browsing; guest-accessible languages and mobile utility links.
- [x] Tests: 63 pass, including catalog pagination, shop allocation and category compatibility; POS/stock tests remain mock-only.
- [x] Home checked at 320/360/390/768/1280px in Myanmar and English; one matching hero download, no horizontal overflow or runtime errors. Real catalog sorting/local-cart flow and guest utilities checked at 390/1280px with database writes blocked.
- [x] Preview compilation reports build OK; changed-file lint exits 0 (two existing Fast Refresh warnings).
- [ ] Whole-project lint remains blocked by 1,203 pre-existing Prettier errors in untouched generated Supabase files; 17 existing Fast Refresh warnings. No new errors.
- [ ] Exact TypeScript and Nitro node-server command verification remains unavailable: this environment requires automatic builds/type checks and prohibits manually running project builds/type checks. VPS compatibility is not claimed from preview compilation alone.

## Phase 1 visual correction (approved 2026-12-03)

- [x] Compact integrated hero; square category artwork; compact homepage shop tiles; aligned product cards.
- [x] Guest language dropdown and refined navigation, retaining shared bar dimensions.
- [x] 63 tests pass; changed-file lint exits 0 with two existing Fast Refresh warnings; preview compilation OK. Bilingual homepage checked at 320/360/390/768/1024/1280/1440px; real cart and Discover More verified without transaction writes.
- [ ] Signed-in owner device check remains owner-dependent; no real POS or stock transaction submitted.

## Package A remaining (deferred)
- POS full-catalog text search (search shows first 8 matches of loaded list; barcode is full-catalog)
- Merchant order cards, shop settings sections, receipt settings and new-shop layouts
