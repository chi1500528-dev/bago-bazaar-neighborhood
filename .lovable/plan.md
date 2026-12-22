# Product Detail, Cart, Checkout, Account, Notifications, Addresses and form examples

Continues from checkpoint `18b5c3d`. Visual work plus the few interactions named below. No database, SQL, policy, permission, pricing, stock, order, Guest Checkout server or payment rule changes. Nothing is published or deployed. No real orders, messages or address writes during checks.

## What I confirmed before planning

- Categories directory: a main category with an Admin-uploaded image shows that image instead of the Home artwork. All 29 main categories have one, so the directory never shows the Home artwork today.
- Opening-hours test ("Closes 21:00"): not a regression in opening hours. The hours are read correctly ("9:00 AM–9:00 PM" becomes 09:00 and 21:00). On Dec 22 the hours dropdown was replaced by the theme-aware dropdown, which shows its choice as text; the test (last edited Dec 20) still reads it like the old dropdown and gets an empty value. The Home redesign did not touch it.
- Cart badges (phone bar, desktop header, desktop tools) count total units today, not product lines. The cart has no "Clear all" action yet.
- Cart page: one bordered section per shop with a separate summary box per shop; no overall summary.
- Product Detail: the breadcrumb sits inside the right-hand column; phone bar shows a category label; desktop has two full-width button rows.
- Checkout: fulfilment choice, collapsible sections, payment is one line of text (pay on delivery). Guest Checkout is a separate screen with a dropdown for delivery/pickup.
- Account: Notifications is an expanding row listing an unread-chat link and the last five orders.
- Notifications data: order status changes are stored with real timestamps and are readable only by people allowed to see the order. Promotions: 1 exists, 0 are currently published. There is no stored "read" marker for notifications anywhere.
- Addresses: stored as label, recipient, phone, township and one address text. 3 saved addresses, all single-line. The add/edit form opens inline above the list.
- Form examples: only about 28 fields in 18 files have any placeholder today.
- Reference images received: Product Detail (phone, desktop), Cart (phone, desktop), Checkout delivery (phone, desktop), Account (phone), Address Book, Add Address (phone, desktop). Checkout pickup, desktop Account and Notifications were not among them; I will build those from your written description in the same visual system.

## Checkpoint 1 — finish the previous batch

1. Categories directory: main categories always use the Home category artwork (still on phones/tablets, existing hover motion with reduced-motion fallback on desktop). Subcategories keep their own image or the neutral fallback. Uploaded images and records are untouched.
2. Categories and Saved controls: keep the on-page search; add the existing sort control to Saved only where it is meaningful (newest saved, price, name) and an in-stock toggle; Categories directory keeps search only (no invented filters). Neither ever opens Marketplace Search.
3. Opening-hours test: update the stale check to read the shown choice ("21:00") from the new dropdown. Same expectation, no behaviour change.
4. Run the outstanding checks: Category Detail highlight, expand/collapse, Back, return from product, search/filter/sort, old category links; Saved search/removal/rollback/badge; Search and Shop Detail grids and Quick View; shop-card strips unchanged; guest/customer/merchant Workspace visibility; wide Android-app tablet layout.

## Checkpoint 2 — Product Detail, Cart, Checkout

Product Detail
- Phone/tablet: top bar with Back + label and Cart with count; no logo, no category label, no bottom tabs. Square rounded image panel with the full product visible, gallery thumbnails kept, discount badge top-left, heart top-right without a circle. Then name, green price, original price only when discounted, stock chip, compact seller card with Visit Shop, quantity card, description under a thin divider. Fixed bottom bar: Chat, price × quantity, Add to Cart.
- Desktop: breadcrumb "Home / Product name" above the two columns. Left: square gallery. Right: stock chip, name, price, description card, seller card, one action card (quantity left; Chat and Add to Cart right).
- Unchanged: address, Back history, Saved, price, stock limits, Chat sign-in return, add-to-cart logic.

Cart
- Phone/tablet: header "Cart (N)" with Clear all; the one-shop hint; one rounded card per shop (shop name + Visit Shop, product rows with small image, name, unit price, quantity control, icon-only Remove, tinted footer with that shop's subtotal and Checkout (units)). Bottom tabs with Cart active.
- Desktop: Cart header with logo, "Cart (N)", Continue Shopping, Clear all. Shop cards left; one Cart Summary right showing shop count, total units and merchandise value only. No combined checkout button. Green footer kept.
- Counts: title and every Cart badge show distinct product lines; summary shows total units; each Checkout button shows that shop's units.
- Clear all: confirmation first; empties only the cart currently in use on this device (guest cart or this account's cart); Cancel changes nothing.
- No delivery fee anywhere in Cart.

Checkout (signed-in and Guest)
- Phone/tablet: header with Back to Cart and title, no bottom tabs. Item summary card, Delivery/Pickup segmented buttons (only what the shop offers), contact/address card, payment card, optional note, merchandise-only summary. Fixed bottom bar with total and Place Order, with keyboard and safe-area clearance.
- Desktop: checkout header with logo, Back to Cart and title. Left: fulfilment, contact/address, payment, note. Right: item summary, total, Place Order, kept in view while scrolling. Green footer kept.
- Payment: three choices: COD, KBZPay, WavePay. COD stays the only working method. Choosing KBZPay or WavePay shows "online payment is not available yet" and disables Place Order until COD is chosen again. Nothing about the choice is sent or stored.
- Totals show merchandise only for delivery and pickup; the short "courier fee paid separately" note stays for delivery. The 1,500 MMK sample fee is not copied.
- Pickup needs name and phone only and shows the shop's real pickup details. Delivery keeps saved-address selection, editable autofill, township and optional save.
- Guest Checkout gets the same layout with its contact rules, tracking code and Find an order unchanged.
- Validation, price/stock re-check, changed-price review, busy state, uncertain-result recovery and duplicate protection are untouched.

## Checkpoint 3 — Account, Notifications, Addresses

Account
- Phone/tablet: profile card (avatar, name, email, role badge, Edit); My activity (Shipping Addresses, Notifications, conditional merchant registration/pending); Settings (Language, Appearance, Sound) as plain compact rows without icon boxes; Help and Policies; Sign out; red Delete Account.
- Desktop: two columns. Left: profile, Sign out, Delete Account. Right: My activity and Settings. Help and Policies are not repeated on Marketplace desktop (they are in the footer) but stay in My Shop and Admin, which have no footer.
- Profile editing, read-only email, deletion, roles and workspace Back destinations unchanged.

Notifications (new signed-in page, opened from a right-chevron row)
- Back to Account, title, Mark all as read. Chips: All, Orders, Promotions. No Chat here.
- Orders: the customer's own real status changes, grouped Today / Yesterday / date, each linking to that Order Detail.
- Promotions: only currently published promotions with their real start date. Today that list is empty and will say so.
- Read state: there is no stored read marker, so in this step read/unread is remembered per account on the device being used and worded accordingly. It will not follow the customer to another device.
- For read state that syncs across devices I will write a small review-only database draft (one table of the account's read markers, visible only to that account) with a validation checklist, and not apply it without your approval.
- Guests are sent to sign in. Merchant/staff sounds, order alerts and chat badges are untouched.

Shipping Addresses
- List: Back to Account, title, Add Address; one card per address with label icon, recipient, phone, address; default has a green border and badge; Edit, Set as default, Delete with confirmation.
- Add/Edit becomes its own view (address-bar state, so Back returns to the list without saving). Type chips Home, Work, Family, Other with a custom label; existing custom labels are kept. Contact card; location card with Township, Ward/Village, House/street, optional delivery instructions; Set as default switch. Fixed Save on phone/tablet; two-column layout with Save bottom-right on desktop.
- No database change: the three location fields are saved together in the existing address text on separate lines, and split again only when that is exactly reversible. Older single-line addresses open whole in the House/street box and save back unchanged unless edited. Ward and instructions stay optional so old addresses remain valid.
- Checkout autofill keeps reading the same saved text.

## Checkpoint 4 — helpful examples in fields

- Add bilingual examples in the dictionary and apply them across Marketplace, My Shop, Staff, Admin and shared forms: names, phone ("09-xxxxxxxxx"), email, ward, street, delivery instructions, product name/SKU/barcode/price/quantity, shop name/address/category, staff name, promotion and support fields; task-specific search hints; guidance text for passwords and codes.
- Examples are hints only: never a starting value, never submitted, labels stay visible, no validation or submission change.
- Report: which forms already had examples and which were updated.

## Checks and report

- Widths 320, 360, 390, 768, 1024, 1280, 1440, 1920; Myanmar and English; light and dark; Android-app tablet in landscape.
- Small tests for the rules that change: cart line count vs units, Clear all with cancel and account isolation, unsupported payment blocks Place Order, address text round-trip, notification grouping/filtering/read state.
- Each checkpoint saved separately, with previews and a list of completed, unverified and blocked items.

## Technical details

- Desktop layouts use the existing `desk` variant so the Android app stays app-style at any width.
- Cart: new `clearCart` beside `removeLine` in app state, acting on the active cart key only; badges switch from summed quantity to `cart.length` in the shell and desktop tools.
- Checkout: payment choice is local UI state; `place_order` and the guest order call keep their current arguments. Phone action bars reuse the shared shell bar tokens.
- Notifications: new route reading `order_status_history` joined to the account's own orders (existing access rule) and `promotions` (existing public-read rule); read markers in account-keyed local storage; draft SQL only in `supabase/pending/`.
- Addresses: compose/split helpers in a platform-neutral domain file with tests; form selected via a validated search param on `/addresses`.
- All new wording in `src/lib/i18n/dict.ts`; semantic theme tokens only.

## Optional ideas (not included)

- Make switching the default address a single safe step shared by Addresses and Checkout (needs approved database work).
- Separate stored fields for ward and delivery instructions.
