# Bago Market customer redesign — batch 2 (from checkpoint 4b201ff)

Scope: Shops directory, public Shop Detail, Marketplace Search and Filter, customer Orders and Order Detail, customer Messages, Login/Register/Reset Password, full Myanmar dates, the rest of the example-placeholder audit, and all outstanding verification. Product Detail, Cart, Checkout, Account, Notifications, Addresses, Home, Categories and Saved stay as approved unless a check finds a specific fault. Guest Order Tracking/Order Success and Help/About/Contact/Terms/Privacy are left for a later batch.

The Stitch screenshots and prototype are layout references only: the real logo, real data, real routes and existing rules are used throughout. The prototype's defects (static results, filters that do not apply, wrong shop links, wrong bottom tabs, logo in a white box) are not copied.

## What I found in the current app

- Shops list (`/?tab=shops`): cards carry Follow, Chat, a shop icon link, the shop's own category chips and a swipeable strip of up to six product tiles with hearts. Tabs today are All, Featured and Following only; no shop-category chips, no count, no shop search.
- Live data: 2 approved shops (Baby & Mum, Food), 0 featured, 2 follows, 7 conversations, 9 orders (1 completed, 8 cancelled, none active).
- Follower count: the database lets a signed-in person read only their own follows, and no public count exists. A true follower number cannot be shown today without a database change.
- Shop Detail: Back, Chat and Follow sit above the cover; description, address, phone, hours and delivery/pickup are always open; product categories and search/filter come from the shared product browser.
- Search: one field with Filter already; shop matches use large shop cards; no removable filter chips; the filter (category, min/max price, in stock, delivery/pickup) already works with real data and already has a draft-until-Apply sheet.
- Orders: one heading, Active/History tabs, status chips only on History, no search. On desktop the list sits beside an inline detail pane. Customers can cancel a pending order only; there is no Confirm Received action today.
- Order Detail already shows a delivery-fee line when a fee is above 0.
- Messages: phone inbox and conversation exist with search, Unread/Archived, pin/archive menu, drafts, retry and product context. Dates use short month names ("ဒီ").
- Auth: Login/Register tabs, Google, Remember me (remembers the email only), email code sign-up and code-based reset already work; only the layout and examples change.
- Dates: short or browser-default month formats appear in Chat, order times, Notifications, the cash ledger, receipts, POS stock history and the product import list.

## Checkpoint 1 — Shops directory, Shop Detail, Search and Filter

Shops directory
- Scoped shop search field (name only, never opens Marketplace Search) and one scrollable chip row: All, Featured, Following, then the real Marketplace categories that approved shops belong to. Real matching count beside the heading. Search text and chip live in the address so Back restores list, filter and scroll.
- New compact shop card: identity row using one shared shop-identity piece (real logo or the approved shop-icon fallback, same name and supporting-text styling as Shop Detail), category, product count and delivery/pickup line, with a compact Visit Shop at the right. Below, a softly tinted area with up to three real product previews (image and price, each linking to its product) and a "+N more" link to the shop.
- Follow, Chat and the shop's own category chips are removed from these cards only; both actions stay inside the shop.
- One card per row on phones; two or three per row on tablets and wider.
- The Categories page keeps its current shop cards (its chips are scoped to the chosen category and were approved separately).

Follower count
- Shown nowhere until it can be true. I will prepare a small review-only draft in `supabase/pending/` (a read-only count for public shops, no personal data) and leave the slot out of the layout until you approve applying it.

Shop Detail
- Phone/tablet: compact focused bar with Back (to the list it came from, in-app fallback to Shops) and the real Cart count; shopping header and bottom tabs hidden there. Desktop keeps the approved header and footer.
- Compact cover, shared identity, real township, product count and delivery/pickup eligibility; Follow and Chat side by side with today's sign-in rules.
- "Shop information" as one expandable section, closed by default, holding the real description, address, phone, hours, delivery and pickup notes and the existing map. Nothing invented; empty items are omitted.
- One compact row with in-shop search, Filter and Sort, then the shop's own category chips starting with All (real count). All scoped to this shop. Product grid, Save, stock, cart and Quick View unchanged.

Search and Filter
- Remove the leftover heading/filler; keep the single field with Filter.
- Applied filters shown as removable chips (category, price range, in stock, delivery/pickup); removing one keeps the search term and the others.
- Matching shops as compact rows (shared identity, category, product count, chevron); two side by side on wide screens. Products heading and Sort on one row; shared grid (two columns on phones, four at 1440 px).
- Filter: bottom sheet on phones/tablets/Android app, centred compact dialog on desktop browsers. Min/max price side by side with examples, concise bilingual message when min is above max, Clear all resets every filter but keeps the search term, Close cancels the draft, actions stay above keyboard and safe area.
- The same chip and sheet styling is reused by the existing scoped filters in Shop Detail, Category Detail and Saved, without adding filters to them.

## Checkpoint 2 — Orders, History and Order Detail

- Orders page: approved header and bottom tabs, scoped search (order number or shop name, this customer's orders only), Active/History segmented tabs, chips beneath — Active: All, Pending, In Progress (accepted, preparing where a shop used it, ready, out for delivery); History: All, Completed, Cancelled — each with a real count. No new statuses or transitions.
- Cards: order number and status badge on one row, shop, delivery/pickup, real date and time, merchandise total, View Details; a small true step indicator on active orders only.
- Desktop: the side-by-side detail pane is replaced by a responsive card grid (two at 1440 px, three when wider, never one stretched card) and Order Detail opens as its own page.
- Order Detail: phone/tablet focused Back + order number bar without shopping header or bottom tabs; status and real timeline, shop identity with the existing Chat, item rows (image, name, unit price, quantity, line total), payment summary without a delivery-fee line; delivery shows the customer's own address, contact and note, pickup shows the shop's real pickup information. Desktop: Back/number/status above two columns. Cancel stays the only customer action; Confirm Received is not added because it does not exist today.
- Tab, chip, search and page stay in the address so Back from a detail restores them with scroll.
- Guest Find an order and private tracking are untouched.

## Checkpoint 3 — Messages and Authentication

Messages (customer)
- Phone/tablet list: no page heading, compact search ("စာသား ရှာဖွေရန်"), full-width rows with dividers, avatar, name, one-line last message, time and real unread badge; Unread/Archived and the existing menu kept.
- Conversation: Bago Market header stays, search row and bottom tabs hidden; account bar fixed under it; only messages scroll; compact bubbles, real times, full date dividers with Today/Yesterday, product previews; composer fixed above the keyboard with drafts, retry, product context and remove-preview preserved.
- Desktop: two panes at about 30/70 with independent scrolling, fixed bar and composer, bubbles capped in width.
- My Shop and Staff Messages share the same component, so they get the visual polish but keep their own headers, tabs and tools; no customer navigation is added there.

Authentication
- Login, Register and Reset Password restyled to the references: centred official logo and title, compact Login/Register tabs, Google, divider, labelled fields with the visibility toggle, Remember me and Forgot Password on one row, green action, switch link. Form 420–480 px wide on desktop with header and footer.
- No behaviour changes: same fields, same password rules, same email code (6–8 digits), resend timer, Terms acceptance exactly as today, same reset sequence, same return-to-checkout path, and staff/merchant/admin still go straight to their workspace without a customer flash.

## Checkpoint 4 — Dates and example placeholders

- One shared, platform-neutral date formatter with full Myanmar month names ("၂၀၂၆ ဒီဇင်ဘာ ၁၆") and matching English, Bago time, Today/Yesterday for chat. Applied to Messages, Orders and timeline, Notifications, receipts, cash ledger, POS stock history, reports labels and the product import list. Display only: stored times, date filters and report calculations are not touched.
- Finish the placeholder audit: Login/Register/Reset Password, product and shop forms, POS and stock, Staff management, Admin content. Concise bilingual examples only; labels stay, nothing is pre-filled, no validation or layout changes. I will report which forms already had examples and which were updated.

## Checkpoint 5 — Verification and report

- Outstanding checks from earlier batches: Category Detail (highlight, expand/collapse, Back, return from product, old links), Saved (search, in-stock filter, removal, badges), Search and Shop grids with Quick View, Workspace visibility for guest/customer/merchant, signed-in Checkout, Account, Notifications and Address forms.
- New screens in Myanmar and English, light and dark, at 320, 360, 390, 768, 1024, 1280, 1440 and 1920 px, plus the Android-app layout emulated on a wide tablet and in landscape, with overflow checks.
- Write flows use stubbed responses only: no real orders, messages, payments, address or account changes, and no database changes.
- Re-confirm the kept rules: Cart badges count lines, Checkout counts units, one checkout per shop, merchandise-only totals, KBZPay/WavePay never submit, Guest Checkout and private tracking unchanged, Notifications read marks device-local without Chat.
- Final report: what was built, what was seen in a browser, test totals, limits, and phone/tablet/desktop previews.

## Limits I already know

- The real Android app cannot be run here; it will be reported as not tested.
- Signed-in screens are checked with stubbed sessions and data, not a real account.
- There are no active orders, featured shops or published promotions in the live data, so those states are checked with stubbed data.
- Follower counts wait for your approval of the small database draft.

## Technical details

- Shops: extend `feedSearch` in `src/lib/domain/mobile-home.ts` with `cat` and `q`; add category, township, delivery/pickup flags and an exact product count to the shop feed read in `src/lib/home-feed.ts`; new `ShopIdentity` and `ShopListCard` components; `ShopFeedCard` stays for Categories.
- Shop Detail: add `shop` to `focusKindFor`/`FocusHeader`; collapsible info block in `src/routes/shops.$slug.tsx`; `ProductBrowser` options for the compact control row.
- Search: `FilterChips` built from `CatalogFilters`; `CatalogFilterSheet` renders a sheet or a centred dialog by `useDeskLayout`; price-range rule in `src/lib/domain` with a test.
- Orders: `CUSTOMER_ORDER_CHIPS` in `src/lib/domain/rules.ts` (pending / in progress / completed / cancelled) with tests; `customerOrders` gains chip, search and per-chip counts; `orders.index.tsx` drops the split pane; `order` focus kind for `/orders/$id`; `OrderDetail` gains the two-column customer layout while the merchant and staff use is unchanged.
- Messages: layout-only changes inside `src/components/site/chat.tsx`, guarded by `side === "customer"` where behaviour differs.
- Dates: `src/lib/domain/dates.ts` with explicit Myanmar month names and tests; callers switch to it.
- Tests: focused additions on top of the 361-test baseline (shop card links and no Follow/Chat, filter chips and Clear all, price range, order chips mapping and search, date formatting), then the full run.
- Follower draft: `supabase/pending/shop-follower-count.sql`, review only.
- No migrations, no publishing, no deployment.
