# Customer redesign batch 2 — verification report

## Implemented

1. Shops / public Shop Detail / Search and Filter: scoped shop search and category chips, exact directory count, compact identity and three-product previews with genuine remaining count; no listing Follow/Chat or shop-owned category chips. Shop Detail shares its identity styling, keeps Back/Cart and five app tabs with Shops active, puts Follow and Chat together and collapses information. Search has removable applied filters, compact shop rows, exact matching count, a four-column wide grid, and a compact desktop modal / app-style bottom sheet. Invalid price ranges cannot be applied; Clear all keeps the query.
2. Customer Orders: Active/History and real status chips/counts, scoped order-number/shop-name search, compact cards and customer progress steps, responsive grid, separate focused Order Detail with shop/Chat, items, timeline, fulfilment and merchandise summary. No new transition or Confirm Received. Legacy preparing is displayed through compatibility as confirmed, not offered as a new step. Merchant/staff shared cards retain their actual statuses.
3. Messages and Auth: compact customer inbox, app-style conversation area through tablet widths and native wide layouts, desktop 30/70 panes, shared real shop-avatar fallback, full date dividers, original composer/draft/retry/context preserved. Login/Register/reset use the official logo, compact cards and segmented tabs; OTP, Google, validation, terms, remember-email and workspace return behavior were not rewritten.
4. Full Myanmar date formatter: explicit full month names and Yangon dates/time on Orders, Chat, Notifications, receipts, cash ledger, POS stock history and import history. No stored timestamp or report calculations changed.
5. Example audit: useful bilingual placeholders in auth, merchant product/shop fields, description helper, SKU/barcode, price/stock, receiving/corrections, staff name/email, Admin category/promotion fields and receipt notes. Existing examples in Checkout, Guest Checkout, Account and Addresses retained. Existing task-specific search hints and unknown-cost hints retained where more useful than numeric examples. No placeholders became values.

## Automated checks

- Final suite including the last placeholder additions: **365 passed, 64 files**. Four focused shop-list tests were added; existing stale tests now follow the approved UI rather than listing Follow/Chat. Feed pagination and Follow behavior remain covered separately.
- The last placeholder additions passed the 9 auth-return tests.
- Build log after the last source change: **build OK**.
- Final full rerun at 17:09 UTC: **365 passed, 64 files** in 40.49 seconds.

## Browser checks completed

- **Real read-only data**: Shops / Shop Detail / Search / filters at 390, 768, 1440 and 1920 px, Myanmar and English, light and dark. No horizontal document overflow. Actual two-shop counts, actual product prices and availability used; no sample businesses were added.
- Category Detail: expanded subcategories, selected Myanmar Food, collapsed without losing selection, old `/c/food-myanmar` redirect, Back to directory.
- Shop Quick View: actual kettle opens correctly after hydration, closes to its shop, at 390 and 1440 px. Direct and modified links remain full Product Detail.
- Filters: range error, Clear all reset and kept keyword; 390 px sheet and centered, sub-500px-wide desktop modal; Close cancels.
- Login/Register/code-reset forms at 390, 768, 1440 px; no OTP emails sent.
- **Isolated sessions/data, not real customer accounts**: Account, Address Add/Back without save, Orders/Order Detail, Notifications mark-read and device-only label without Chat, Messages open exact conversation/composer and type draft without sending. Checked at 390, 768, 1440 browser and 1440 emulated native app. No address/order/message writes reached production.
- Saved isolated search, in-stock filter, failed-removal rollback; Cart badge showed 1 line for quantity 2. Signed-in Checkout KBZPay and WavePay both blocked Place order; no order RPC called.
- Earlier 320/360/390/768/1024/1280 language/theme matrix reached those widths for Shops/Shop Detail/Search/Auth; its run later stopped at a fixture/loading check at 1440. The separate real-data checks above covered 1440 and 1920. This is not a claim that every screen was checked in every matrix cell.

## Not verified / limitations

- Actual Android app, physical keyboard/safe area behavior, landscape on a physical tablet: **not tested**. Native layout was emulated, not installed.
- Live signed-in customer/merchant/staff/admin accounts, live access-policy isolation and Google/OTP email delivery: not exercised. Existing regression tests cover role/return behavior, not real accounts.
- Exhaustive matrix for Orders, Messages, Account, Addresses and Checkout in both languages/dark mode; all individual sort/search combinations and scroll return paths; successful Saved removal and cross-tab badge synchronization; customer Checkout submit/recovery: not exercised in this browser batch. No real orders were placed to test them.
- Product-linked message preview still uses the existing product link representation; no new attachment family or menu added. Real unread counts and permission logic unchanged.
- Some screenshots catch private images before signing/loading completes; no image files or authorizations were changed.
- Follower counts omitted. `supabase/pending/shop-follower-count.sql` is review-only, **not applied**. Cross-device notification and atomic-default-address SQL were not applied.
- No publish/deploy, production data mutation, real chat message, payment or order. Guest tracking/success and Help/legal pages unchanged.

## Preview files

Phone and tablet Shop Detail and desktop Filter previews are supplied in chat. These use genuine shop data. Blank/pending private media areas are not claimed visually verified.
