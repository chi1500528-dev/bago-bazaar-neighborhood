# Bago Market — five briefs reviewed (plan only)

Nothing was built, written to the database or deployed. The two images are used as layout references only. Each part below can be approved on its own.

Suggested order: A (two bugs) → B (shop page) → C (categories) → D (Contact, Terms, Privacy, once you send the inputs) → E (guest checkout, needs a database change with its own approval).

## A. Two customer bugs — no database change

**1. Max price ignores the sale price**
- Cause: the catalog filter compares Min/Max with the regular price only. The iPhone 13 case is 8,000 regular, so Max 7,000 drops it although the card shows 6,500.
- Fix: filter on the selling price inside the database, before pagination: "sale price ≤ Max, or no sale price and regular price ≤ Max" (same for Min). This is safe because the database already refuses a sale price that is not below the regular price (checked live: no exceptions). It applies to Search, category pages and shop pages.
- Not included: sorting by price still orders by regular price. Correct sale-price sorting needs the pending `catalog-effective-price.sql` column, which stays deferred and unapplied.

**2. Shop chat lost after sign-in**
- Cause: the signed-out "Chat with shop" button opens sign-in with no return address, and the list of allowed return addresses contains only account pages, so sign-in ends on Home.
- Fix: allow exactly two more internal destinations, the shop page and the product page with `chat=1`. After sign-in the customer lands on that shop and the chat panel opens once; nothing is sent. Missing shop → existing "not found" state; chat fails to load → existing retry box.
- Unchanged: returns for Cart, Checkout, Orders and Wishlist, Google sign-in, and merchants going to My Shop.

## B. Public shop page

Reused: the shop page, the shared product browser, the existing filter sheet, product card, Chat button and shop category list.

- Header: shorter cover; shop name → Delivery / Pickup badges (only those the shop offers) → opening hours on their own line with a clock (only when set). The township chip leaves the badge row.
- One "About & contact" section, closed by default: description, full address, tap-to-call phone and the delivery note. It replaces today's always-visible contact block and the separate About.
- Products: search + one Filter + Sort in a toolbar, then category buttons, then the grid. The desktop left Filter card is removed for shops only; Filter opens the existing sheet (price, in stock, delivery/pickup). Category and Search pages keep their current layout.
- Category buttons: "All" plus only this shop's categories that have a published product (today 4 of the pilot shop's 6; the 2 empty ones stay hidden). One swipe row on mobile. Works together with search, filter and sort.
- Grid: 2 columns on mobile, 4 on desktop. Shop name hidden on cards in this grid only; prices, wishlist and Add to Cart unchanged; calm placeholder for missing photos.
- Flags: Sort remains the existing drop-down; no "On sale" filter is added.

## C. Marketplace categories

- **Home cards**: tighter padding and label spacing in the category cards only; swipe row kept; nothing else on Home changes.
- **Categories directory**: compact heading; cards with artwork on top and the name attached below. Tapping a main category opens a panel under its row with image-based subcategory cards in a sideways row (arrows on desktop only when cards are off screen). Tapping a subcategory (small down/up chevron) opens a sideways row of its products below; tapping again closes it. No page change and no forced scrolling. "View all" stays a separate link to the existing category page. A main category without subcategories shows its own product row.
- **Category detail**: one card with the image and the name in an attached footer; image-based subcategory cards. No products at all → compact empty state without filter/sort. Filters returning nothing → controls stay.
- Data found: 29 main categories all have images. 16 subcategories exist, only 1 has an image; the Admin category form already uploads subcategory images into the existing field, so no new field is needed — the rest show the icon fallback until you upload. **No published product is assigned to a subcategory today**, so every subcategory product row would say "No products yet" until shops choose subcategories.

## D. Contact, Terms, Privacy — findings

- **Contact**: shows "Direct contact details have yet to be published"; no email. Needs one approved support email and a short "use shop chat for product, delivery, pickup" note. No form.
- **Terms**: one placeholder sentence in each language. Draft sections: who sells (the shops, not Bago Market), shop approval, one-shop cart, shop delivery or pickup, payment on delivery/pickup only, order questions and cancellation as the app works today, account rules, contact.
- **Privacy**: four short lines plus "full policy soon". Data actually handled: email/Google sign-in, name, phone, saved addresses, order recipient details, chat messages, wishlist, shop details and photos; cart, language and theme stay in the browser. Stored with Supabase; site runs on your Google Cloud server; Google is involved only for Google sign-in.
- **Deletion finding**: "Delete my account" removes the sign-in, profile and roles and closes owned shops. Saved addresses, past orders (recipient name, phone, address), wishlist and chat messages are **not** removed. The current page says name and phone are deleted, which is only partly true. You decide: delete addresses, wishlist and chats too, and keep or anonymise order contact details.
- **Public deletion link**: none exists. Proposal: a "Delete your account" section at `/privacy#delete-account` with the in-app steps and the support email.
- Bilingual draft wording follows once the inputs below arrive, with open items marked. No legal or Google Play compliance claim.

## E. Shop share links and guest checkout pilot

**Works today**: `/shops/<slug>` opens signed-out; the logo and Home tab lead to Bago Market Home; no other shops are promoted on the shop page or checkout. My Shop has "View as customer" but **no copy-link control**.

**Blocked by the current database**: checkout requires sign-in; the order function refuses callers without an account; every order must have a customer account; orders are readable only by their customer, the shop and admin.

**Proposed flow**
- My Shop: a "Copy shop link" button (public address only).
- Checkout, pilot shop only: "Continue as guest" beside sign-in. Guest enters name and phone; address only for delivery. Cart is kept when switching to sign-in or after a recoverable error. Chat, Wishlist, saved addresses and order history still need sign-in.
- After ordering: confirmation with fulfilment method, a note that the shop will call to confirm, and a private status link with a long random code. The page shows status, items and total only.
- Lost link: the guest calls the shop, which finds the order by number and phone. Cancellation: the guest asks the shop, using the existing shop-side cancel. No new rules.

**Smallest database change (separate approval, staged for review first)**
- Orders may have no customer account when they carry a guest code (only a scrambled copy is stored).
- A guest-checkout switch per shop, changeable by admin only, off by default. Turning it off stops new guest orders; existing ones keep working.
- Two new server-only functions: place a guest order (same price, stock, fulfilment and duplicate-request checks as today) and read one guest order by its code. Table permissions are not loosened; guests never read tables directly.
- Fake-order safeguards: phone format check, one order per repeated request, and a limit on open guest orders per phone per shop.
- App: checkout, a new guest order page, merchant order cards showing "Guest", Privacy text for guest name, phone and address.

## Verification after each approval

- 390 px and 1280 px, Myanmar and English, with screenshots (shop page with About & contact open; directory with a product row open; category detail).
- Checks: hours order, single desktop Filter, category + search + filter together, card alignment, no sideways page scroll, arrow size, Chat and cart unchanged, price filter at 7,000 and 6,000, sign-in return to chat.
- Signed-in and order-writing checks use sample data in the browser only; live writes stay blocked, as agreed for barcode work. Android Chrome and the installed app are reported separately and marked untested unless run on a device.

## Decisions needed from you

1. Support email to publish on Contact.
2. Account deletion: what else to remove, and whether past orders keep contact details.
3. Terms: who may cancel and until when, refund/return stance, how disputes are handled.
4. Guest pilot: maximum open guest orders per phone (suggest 2), and whether the status page shows the shop phone.
5. Categories: accept empty subcategory product rows for now, or hide subcategories without products.

## Technical details

- A: `src/lib/catalog.ts`, `src/lib/domain/auth-return.ts`, `src/components/site/chat.tsx`, `src/routes/shops.$slug.tsx`, `src/routes/p.$id.tsx`, tests.
- B: `src/routes/shops.$slug.tsx`, `src/components/site/browser.tsx` (opt-in shop layout), `cards.tsx` (opt-in hide shop name), one read of published category ids in `src/lib/queries.ts`, dictionary keys.
- C: `src/routes/index.tsx`, `home-layout.css`, `src/routes/categories.tsx`, `src/routes/c.$slug.tsx`, `scroll-rail.tsx`, `catalogQuery` reused.
- D: `contact.tsx`, `terms.tsx`, `privacy.tsx`, dictionary; optional change to `account.functions.ts` after decision 2.
- E: SQL staged in `supabase/pending/guest-checkout.sql`; server functions with the service key; `checkout.tsx`, new guest order route, `merchant.tsx`.
