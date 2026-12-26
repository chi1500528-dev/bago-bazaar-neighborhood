# Bago Market continuation roadmap

Current owner-approved scope, December 6, 2026. Development continues with Lovable from migration-free **`406f924`**. Historical plans are superseded wherever they conflict with this roadmap. Package scope is not approval to implement every item now.

## Completed foundation — preserve, do not rebuild

- [x] Approved bilingual Home and shared light/dark styling, local fonts, approved artwork/logos, floating role-aware mobile navigation, desktop search/filter and green footer.
- [x] Account Appearance setting for all roles: Light, Dark and System (default), persisted locally with startup restoration and automatic device-theme following.
- [x] No account side card on any customer page (Shipping addresses included); Back button on every page except Home, desktop and mobile.
- [x] Google sign-in on Sign In and Sign Up (web): relay-safe ID-token flow with nonce and state checks, bilingual states, `returnTo` preserved. **Owner step before it works:** add `https://bagomarket.shop/auth` to the Google OAuth client's Authorized redirect URIs. Live sign-in not yet tested.
- [ ] Google sign-in inside the Android/iOS app: needs native Google Sign-In (ID token + nonce) and a rebuilt APK; the app currently shows a notice and keeps email sign-in.
- [x] Account navigation cleanup: account-scoped saved-item count in the header, no redundant Wishlist row in Account, no desktop sidebar on Account/Wishlist/Orders (including order details), and mobile-only Support & Legal. Account retains activity links, merchant/admin access and sign-out; search and sound controls unchanged. 
- [x] Approved card style extended to interior pages: customer order cards, category detail header and pills, logo-and-name shop cards in Category and Search, Checkout sections, shop storefront header, Help/Contact/About/Terms/Privacy and the Account sidebar.
- [x] Paginated public catalog, stable ordering, cancellable mobile filters, shopping/account error recovery, wishlist/cart, auth/recovery, customer order pagination and existing address handling.
- [x] Fresh checkout quotes, price-change confirmation and existing same-key recovery; later database enforcement remains separate.
- [x] POS transaction safeguards and durable retry, catalog-wide exact barcode lookup, compact Sell, paginated/filterable inventory and audited stock receiving/corrections/cost snapshots.
- [x] Merchant order pagination/cancellation safeguards, independent report recovery, bilingual 58/80 mm receipts and settings-save scoping safeguards.
- [x] Messaging pagination and uncertain-send recovery; administration list/action/category/Promotions repairs.
- [x] Documentation transition: corrected overview/authority, imported Codex handover/backend reference, archived historical reports and saved corrected permanent project memory.

Owner reports successful isolated build/runtime testing of `406f924` on the Google Cloud VPS and existing application/database backups. These were not repeated or independently verified during this cleanup. Historical test evidence is retained in [docs/archive](docs/archive/README.md) and the [final handover](BAGO-MARKET-HANDOVER.md).

## Project settings follow-up

- [ ] Replace the separate Lovable Project Settings → Instructions field with the concise requirements in `docs/project-knowledge.md`. **Blocked: no settings-write tool is available; owner action is required.** Permanent project memory is updated and repository guidance is corrected; the existing settings field is not claimed to have changed.

## Later backend improvements — preserved, not active main

Implemented and locally verified on `codex/bago-market-repair`, not to be rebuilt:

- [ ] Future approved integration/rollout of checkout server price enforcement and replay safety (`checkout-price-and-replay.sql`).
- [ ] Future approved integration/rollout of atomic CSV stock adjustments and durable browser recovery (`csv-atomic-stock-adjustment.sql`; matching caller code).
- [ ] Future approved integration/rollout of atomic default-address selection/save (`set-default-address.sql`; matching caller code).

Current main retains its existing pending SQL files unchanged; the CSV draft and newer address/checkout revisions remain on the preserved branch. All remain unapplied. `catalog-effective-price.sql` is deferred independently. See [backend-safety checkpoint](docs/backend-safety-checkpoint.md) for the accepted release gates and non-destructive rollback guidance. No further infrastructure, verification, SQL or caller integration is authorized by this cleanup.

Until separately addressed, `406f924` retains known server quote/replay gaps, non-atomic CSV expected-stock updates and refresh recovery limits, and non-atomic address defaults. Do not treat a visual integration or historical test count as resolving these gaps.

## Package A — remaining approved scope

- [x] Full-catalog POS name and SKU search (exact barcode lookup is already catalog-wide).
- [x] Merchant order card presentation improvements; retain completed functional repairs.
- [x] Shop settings layout.
- [x] Receipt settings/preview and improved ShopForm/new-shop layout accepted by owner; no redesign. Physical printing verification remains pending.
- [ ] Independent admin product moderation, separate from merchant-editable visibility. Review-only draft prepared in `supabase/pending/admin-product-moderation.sql`; application activation and SQL rollout await explicit approval. See [review notes](docs/admin-product-moderation.md).
- [ ] Persistent shop decision history and stored admin order action reasons.

- [x] Merchant barcode scanning, generation and label printing (website): camera scan in the product form and POS Sell, shop-internal 10-digit Code 128 codes, label preview/print with 1–200 copies. No database change. Checked with unit/component tests and a browser run on sample data with a simulated camera; no live records written.
- [x] Counter POS (renamed from Sell in store): two-pane desktop with an in-card scrolling sale, compact phone header with shop menu, fixed sale bar and sale sheet, on-demand Sales history, and one unpaid draft per account + shop restored on return. No database change. Checked with unit/component tests and a phone + desktop browser run on sample data with a stand-in session; no live sale written. Owner signed-in check on the real shop still open.
- [ ] Barcode follow-ups, all waiting on the owner: (1) pilot shop label printer model and label width × height in mm, then one printed and scanned label — the 40×30, 50×30 and A4 sizes are preview presets only; (2) separate approval for the Android camera permission step in the build workflow plus an APK rebuild — until then the installed app cannot open the camera; (3) an isolated test database, or explicit acceptance of a test shop in the live database, for signed-in testing; (4) real-device checks: Android Chrome, installed app, USB scanner, real camera read of a printed label.

## Package B — approved scope, deferred implementation

- [ ] Bago City merchant eligibility.
- [ ] Individual shop approval.
- [ ] Nationwide customer addresses subject to merchant delivery coverage.
- [ ] Merchant-confirmed delivery fees.
- [ ] Merchant-controlled COD and direct-transfer payment options.
- [ ] Payment verification.
- [ ] Simplified delivery and pickup order statuses.
- [ ] Restricted cashier permissions.
- [ ] Effective sale-price filtering/sorting and correct full-catalog On Sale behavior; keep the SQL draft deferred pending separate approval.

Preserve existing fee/payment behavior and in-progress orders until changes are explicitly approved.

## Package C — approved scope, deferred implementation

- [ ] Admin Appearance Management for hero, background and category artwork, with preview/rollback and existing private-media authorization.
- [ ] Combined POS and online sales reports.
- [x] Chat redesign and management for customers and merchants: search, pin, archive, mark read/unread and merchant quick replies (tables `conversation_states`, `shop_quick_replies` applied Dec 11, 2026). Signed-in check with real accounts still pending; previewed with sample data only.
- [x] Merchant workspace shows shop navigation only (own header, no search/wishlist/cart/bottom bar/Back); "Go shopping" link kept by owner decision.

**Delivery driver apps, routing and live tracking are not approved Package B or C requirements.** Optional staffing/device/returns/offline candidates remain separate, not active tasks.


## Coordinated A–E preview work — December 2026

- [x] A: selling-price Min/Max before pagination and validated shop/product chat return; price sorting unchanged. Public and fixture checks recorded in the review report.
- [x] B: compact shop header, badge/hours order, combined About & contact, one toolbar Filter, full-width grid, shop-only card option. Category button layout prepared.
- [ ] B public shop categories: signed-out read fails because the existing policy invokes `is_shop_owner` without an anon execute grant. Review-only `supabase/pending/public-shop-categories.sql`; apply only after separate approval. Fixtures can check category combinations, but real public chips are blocked.
- [x] C: tighter Home category cards, in-place category/subcategory/product rows, unified detail header and true-empty state. No demo products or asset replacements.
- [x] D: owner-approved support email on Contact; bilingual draft Terms/Privacy and truthful current deletion explanation with public request section.
- [ ] D final wording/refund/return policy and full deletion rollout: owner review and isolated verification required; see `docs/account-deletion.md`. No real deletion or database changes.
- [x] E: Copy shop link for approved shops, fixture-only guest UI and domain rules; SQL staged only.
- [ ] E guest placement/private links: disabled, awaiting separate migration approval, isolated tests and final server/security wiring; see `docs/guest-checkout.md`.
- [ ] Real Android Chrome/installed Android, authenticated live flows and any production release remain outside this run.

## Scroll, sign-in/Back and workspace switcher (Dec 13, 2026, preview only)

- [x] Pinned search/filter rows in Counter POS, Merchant Products, Marketplace Search and shop pages; other pages scroll normally.
- [x] Neutral loading after sign-in; merchants land in My Shop without seeing Shopping, customers in Marketplace; Checkout and shop Chat return paths kept.
- [x] Shared Back row removed; back arrow beside the title on product, order, saved-address and info pages. Shop search/filters/sort now live in the address so Back restores them.
- [x] One workspace switcher (Marketplace / My Shop / Admin) in the header; My Shop and Admin show only their own navigation.
- [ ] Owner: real Android Chrome-installed app check (keyboard over pinned rows, system Back, sign-in with a real merchant account). Screen checks here used sample data with a stand-in sign-in.

## Online Orders and My orders layout (Dec 14 2026, preview only)
- [x] My Shop "Online Orders": New / In progress / History tabs, Today date toggle, History status filter, list + detail on desktop, cards + pop-up on phones, next action as primary button with Cancel kept separate. Dashboard Today / Waiting links map to the new controls.
- [x] Customer "My orders": Active / History tabs kept in the URL, exact status badges, desktop list + detail, pager hidden on one page.
- [x] Customer Order Details never shows a remembered status: loading until the current order is read, retry if that fails; Back restores tab, History filter and page.
- [x] Shop: skip the Preparing step — approved and applied to the shared database on Dec 14 2026 (Confirmed → Ready for pickup / Out for delivery; Confirmed → Preparing still accepted; existing Preparing orders unchanged). Shop buttons now offer the hand-over step on Confirmed orders. Owner check with a real TEST order outstanding.
- [x] Product Quick View on public shop pages (preview only): bottom sheet on phones, dialog on desktop, own Back step, full-details link. Owner check on a real phone outstanding.
- [ ] Product Quick View on public shop pages (owner brief received Dec 14 2026). **Pending — waiting for the owner to authorize the build.**
- [ ] Owner check with real merchant and customer accounts (fixture sign-in only so far). No database change, no order changed, not deployed.

## Categories and shared shop cards (Dec 16, 2026, preview/main sync approved)

- [x] Replace the Categories large-card grid with the existing Home thumbnail rail: vertical at left on phones, horizontal above results on desktop, with shop cards containing only products in the selected marketplace category.
- [x] Add independent shop-specific public-category chips above the existing shared shop-card product strips; preserve Home, Follow, product taps, hearts, prices, three phone tiles, Visit shop and all transactional behavior.

## Saved, shop cards, Categories links, workspace and phone Chat (Dec 17, 2026)

- [x] "Saved" wording in both languages and a phone Saved tab count (signed-in, non-zero only).
- [x] Shop Cards use the shop's own subcategory chips from its eligible catalog, independent per card and scoped on Categories.
- [x] Old `/c/<slug>` screen retired: redirect to Categories with the category kept; Desktop Home tiles and in-app links updated.
- [x] No Marketplace footer in My Shop and Admin; their Account control uses the Marketplace person icon.
- [x] Follow (+) / Following (✓) at one width with a Chat button beside it on Shop Cards.
- [x] Phone Marketplace Messages fills the screen; open conversation hides the bottom tabs and keeps bar and composer in view.
- [ ] Real-phone check of the Chat keyboard behaviour (Android APK, Chrome, iPhone Safari) — waits on the owner's device; only simulated in preview.

## Home, navigation, shared product card, Categories and Saved redesign (Dec 22, 2026)

- [x] App-style header (Saved, Orders, Workspace, Account) and five-tab bottom bar (Home, Shops, Cart, Chat, Categories) on phones, tablets and the Android app at any width; desktop header and compact green footer in desktop browsers from 1024 px.
- [x] Product-first Home: banner, Marketplace category bar, real subcategory chips, paged product grid; four shortcut tabs removed.
- [x] One shared compact product card on Home, Search, Category Detail, Saved and public Shop Detail; Shop Card product strips unchanged.
- [x] Categories directory with its own search; Category Detail with subcategories (collapsed/expanded), count, Sort and scoped search/filter; Saved with its own search and one heading row.
- [ ] Finish the browser checks interrupted mid-run: Category Detail selected state after collapse, product return, old links, Search and Shop grids, Saved (signed-in, stubbed), merchant header, tablet/desktop screenshots of the new pages.
- [ ] Real Android app and physical tablet check of the app-style layout in landscape — waits on the owner's device.
- [ ] 11 of 13 Marketplace subcategories have no image; they show the neutral category icon until images are uploaded in Admin.
- [x] Opening-hours test reads the theme-aware dropdown; same 21:00 expectation, no opening-hours behaviour change.

## Support content and outstanding launch verification

### Android-only overscroll (Dec 16, 2026)

- [x] Tracked WebView-only MainActivity override and clean-build copy after Capacitor sync; clean generation and repeated sync/copy checked in an isolated temporary workspace. No parent, touch-handler, web CSS, Saved or database changes.
- [ ] Android APK compilation: attempted isolated `assembleDebug`; stopped because JAVA_HOME/Java is absent (Android SDK is also unavailable). GitHub Actions result must be checked after the approved main sync; no local APK produced.
- [ ] Physical phone verification: top/bottom pulls on Home, empty Cart, Messages and My Shop, vertical scrolling, horizontal product swipes and floating bar; compare with unchanged Chrome. Owner needs the built debug APK. Not claimed fixed on-device.

These are future follow-ups, not work authorized during documentation cleanup:

- [ ] Owner-provided support contact; preserve Help/Contact entry points. **Waiting for owner-approved content.**
- [x] Privacy section 6 rewritten for the Google Cloud deployment; app-owned Lovable error forwarding and privacy link removed. Account opens inside My Shop and Admin (`/merchant/account`, `/admin/account`).
- [x] Homepage banner upload policy correction: owner approved removing the insert-time metadata check; applied to the shared database with admin role, own banner folder, private bucket and 5 MiB limit preserved. Read-only regression checks kept in `supabase/tests/banner-upload-policy.sql`.
- [ ] Homepage banner real upload verification: waiting for owner retry or an isolated Storage environment. No production upload performed; current banner unchanged. Earlier matching-size PNG tests used a reconstructed file, not the original PNG, and do not verify that original file.
- [ ] Shipping addresses and Help/Legal rows opened from a workspace Account still open Marketplace pages. **Waiting for owner decision.**
- [ ] Owner-approved Terms and Privacy content; preserve current Account links. **Waiting for owner-approved content.**
- [ ] Starter catalog/template content review by local Burmese-speaking shop owners; do not fabricate or seed unapproved content.
- [x] Browser, home-screen, Android launcher and splash icons recut from the approved cart-leaf-pagoda icon with versioned URLs; Account shows personal details as a summary with Edit, and the duplicate Language row is gone.
- [ ] Owner: rebuild and reinstall the Android APK/AAB to see the new launcher icon and white splash; signed-in check of Account → Edit → Save.
- [ ] Owner signed-in customer/merchant/admin smoke checks, including checkout recovery, saved addresses, POS/stock, settings and reports, within the agreed pre-launch scope.
- [ ] Real owner scanner and physical receipt-printer checks; Android device checks and future iOS compatibility remain unverified.
- [ ] Messaging authenticated helper grants/RLS verification; review timestamp-plus-ID read cursor only if exact tied-timestamp per-message state is needed.
- [ ] Future backend rollout: relevant Auth/RLS/PostgREST/relay checks, old/new client cutover, representative lock timing, and backup/restore/rollback evidence required by the preserved checkpoint. **Waiting for separate rollout approval and an agreed feasible verification method; no new Supabase project is requested.**
- [ ] Owner-managed release smoke test for the selected artifact, Caddy proxy and health checks. Existing `406f924` VPS testing is owner-reported; future full-backend release is not established by it.
- [ ] Keep separately recorded VPS/app performance work for an explicitly scoped future task; no audit or configuration changes now.

No publishing, deployment, production transactions or database changes were performed during this documentation transition. Google Cloud VPS/Caddy/Bun/Nitro `node-server` stays the current hosting; alternatives remain historical/optional.

## Customer flow redesign — approved Dec 23, 2026

- [x] Checkpoint 1: Categories directory uses Home artwork; Saved in-stock filter; stale opening-hours test corrected.
- [ ] Outstanding browser checks from `18b5c3d`: Category Detail highlight/expand/Back/return from product, Saved search/removal/badge (signed in), Search and Shop Detail grids and Quick View, guest/customer/merchant Workspace visibility, wide Android-app tablet.
- [x] Checkpoint 2: Product Detail, Cart (line counts, Clear all, summary) and Checkout / Guest Checkout (COD, KBZPay, WavePay shown; only COD orders). Checked as a guest at 390 and 1440 px in English; Myanmar, dark mode, other widths and signed-in Checkout still to check in a browser.
- [ ] Checkpoint 3: Account layout, dedicated Notifications page (device-local read state), Address Book and separate Add/Edit Address view are built and covered by tests; not yet opened signed-in in a browser. `supabase/pending/notification-reads.sql` awaits owner review (not applied).
- [x] Checkpoint 4: Checkout, Guest Checkout, Account and Address examples retained; remaining auth/product/shop/POS/stock/Staff/Admin useful examples audited in batch 2.

## Customer redesign batch 2 — approved

- [x] Checkpoint 1: Shops directory / Shop Detail / Search and Filter; Shop Detail keeps five tabs with Shops active; follower counts omitted, SQL review only.
- [x] Checkpoint 2: customer Orders / Order Detail, no Preparing status or new transition; legacy compatibility preserved.
- [x] Checkpoint 3: Messages and Authentication, workspace parity preserved.
- [x] Checkpoint 4: full Myanmar dates and remaining bilingual examples.
- [x] Checkpoint 5: available browser checks and 365-test run; detailed verified/unverified report in docs/reviews/customer-batch2.md.
- [ ] Physical Android/keyboard verification: no Android runtime, SDK or device here. Owner-device check needed; not passed.
