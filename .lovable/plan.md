# Home, navigation, product cards, Categories and Saved redesign

Scope: Marketplace Home, the shared Marketplace header, bottom bar and desktop footer, one shared compact product card on every full customer product grid, the Categories directory, Category Detail and the Saved page. Search and public Shop Detail change only their product grids. No database, SQL, policy, permission, checkout, Guest Checkout, pricing, stock, Messages, POS, Reports or workspace change. Nothing is published or deployed.

## What I confirmed in the current code and data

- Home (`/`): phones show four shortcut tabs, the banner and shop-grouped cards; desktop shows the category row above the banner, then shop cards. Two separate trees switched in JavaScript at 768 px.
- Shops is Home with `?tab=shops` (All / Featured / Following). Saved is `/wishlist` (and `?tab=saved`).
- Bottom bar: floating four-icon pill (Home, Chat, Cart, Orders), hidden on a loaded product page and an open chat conversation.
- Phone header shows only Workspace and Account. Desktop order is Logo, Shops, search, [Orders, Saved, Cart], Chat, Workspace, Account; no Categories button.
- Categories (`/categories`) is a category rail plus shop cards; `?category=<slug>` selects one, and old `/c/<slug>` links redirect there.
- The full product card is used in three places: Search and public Shop Detail (shared product browser) and Saved. The shop-card product strips use their own small tiles.
- Saved shows a title, a separate count line and Clear all; all saved products of the account are loaded at once.
- Live data (read-only): 29 main categories, 13 subcategories under four of them: Food 4, Groceries 4, Fashion 4, Phones 1. All 29 main categories have the approved round thumbnail. Only 2 of the 13 subcategories have an image (Myanmar Food, Mobile Phones); the other 11 have none.
- 8 public products today: 4 in Baby, 1 in Food, 3 without a Marketplace category.

## Layout rule for devices

- App-style (bottom bar, compact header, no green footer): phones and tablets, including touch tablets in landscape up to 1279 px.
- Desktop style: 1024 px and wider with a mouse or trackpad, and everything from 1280 px.
- One fluid page per screen; no fixed 390 or 1440 layouts.

```text
Phone / tablet                        Laptop / desktop
[Logo          Saved Orders WS Acct]  [Logo Shops Categories [ search ] (Saved Cart Orders Chat) WS Acct]
[ search ................ filter ]    [ page content ]
[ page content ]                      [ compact green footer ]
[ Home Shops Cart Chat Categories ]

Category Detail on phone / tablet:  [<  Category name   Saved Orders WS Acct]
```

## Steps

1. Shared headers and bottom bar
   - Phone/tablet header: logo left; Saved (count), Orders, Workspace, Account right; existing icons, 44 px tap areas, no backing circles. Rounded search with the existing filter under it on Home, Categories, Category Detail and Saved (each with its own scope, below).
   - Workspace keeps its rule: hidden for guests and customer-only accounts. Guest Account keeps its sign-in menu. Saved count hidden for guests, while loading and at zero.
   - Remove the four shortcut tabs. Their pages and addresses keep working.
   - Bottom bar: full-width fixed, five labelled tabs in order Home (`/`), Shops (`/?tab=shops`), Cart, Chat (`/messages`), Categories; green active state; Cart and unread Chat counts; safe-area padding and matching page clearance. Still hidden on the full product page and an open conversation; cart/checkout action bars stay above it.
   - Desktop header: Logo, Shops, Categories, flexible search with filter, one compact group Saved / Cart / Orders / Chat, then Workspace and Account. Counts, destinations, role rules and sticky behaviour unchanged.
   - Desktop footer: compact green; logo directly on green with a shortened description (left); About, Contact, Help/FAQ (center); Terms, Privacy, Register as a merchant (right); thin divider, centered copyright. Only the Account & Settings link is removed.

2. Shared compact product card
   - Thin border, rounded corners, square inset image (real photo, existing fallback), heart top-right with no circle (filled green when saved; same instant save and rollback), discount and out-of-stock badges only when true.
   - Shop icon + shop name, product name and green price each on one line with ellipsis; full names kept in accessible labels and tooltips. The original price sits on the price line, so heights never change.
   - Full-width green pill Add to Cart at the same level in every card, 44 px touch area, disabled when out of stock. Existing cart logic and Quick View hook unchanged.
   - Grid: 2 columns on phones, 3–4 on tablets, 5 at 1440 px, more when wider; fixed track sizes so one or two results keep normal width from the left.
   - Used on: Home (incl. category-filtered), Search results, Category Detail, Saved (page and `?tab=saved`), public Shop Detail (no shop line; Quick View kept).
   - Not used on: Shop Card product strips (Shops, Featured, Following), Cart, Orders, POS, Merchant Products.
   - Audit result: no other full customer product grid is in use; an unused category rail component still references the old card and will follow the shared card.

3. Home
   - Order: banner (same artwork, animation, headline and button; compact height) → main category bar → subcategory text chips (conditional) → product grid.
   - Category bar: All first and selected, real main categories with round thumbnails and label below, green ring on selection, horizontal scroll, end arrow on desktop. Selection filters Home in place and is kept in the address (`/?category=food&sub=…`).
   - Text chips only when the selected category has real subcategories; first chip All; reset on parent change.
   - Shop-grouped cards leave Home only. Paged real products, existing loading, error and empty states. The desktop Promotions strip stays below the grid when an active promotion exists.

4. Categories directory (`/categories`)
   - Compact grid of the real main categories: round image left, name right, equal heights; 2 per row on phones, more columns when wider. No All tile, no shop or product feed.
   - Search field filters category names in both languages on the page, with a "no match" state.
   - Selecting a card opens Category Detail.

5. Category Detail (`/categories?category=<slug>`, so existing deep links and `/c/<slug>` redirects keep working)
   - Phone/tablet header: Back arrow + category name in place of the logo, same header actions; Back returns to the directory. Desktop: global header unchanged, compact Back + title in the page.
   - Search and filter act inside the category. No banner.
   - "Subcategories" heading with "View all (N)" and chevron, N from real data. Collapsed: horizontal round tiles with names, All first, green ring. Expanded: the compact card grid replaces the row; collapsing keeps the selection. Section omitted when the category has none.
   - Real product count and Sort (existing options) above the shared grid.
   - Category, subcategory, search, filters and sort live in the address; the expanded state and scroll are restored when returning from a product.
   - An old link to a subcategory opens its main category with that subcategory selected.

6. Saved (`/wishlist`)
   - Search field filters this account's saved products by product or shop name on the page; it never opens Marketplace Search.
   - One heading row: "Saved products (N)" left, small Clear all right. The separate count line is removed.
   - Shared card with filled green heart; removal updates the grid and Saved badge at once, restored on failure. Out-of-stock items stay with purchase disabled.
   - Clear all confirmation, empty state, guest sign-in, data and query keys unchanged.

7. Search and public Shop Detail
   - Only the product grid switches to the shared card. Shop results on Search, filters, sort, shop cover, Follow, Chat, hours, delivery/pickup, map and shop category buttons are untouched.

8. Checks
   - 320, 360, 390, 768, 1024, 1280, 1440, 1920 px; Myanmar and English; light and dark.
   - Guest / customer / merchant header visibility; Saved and Cart counts; Home category and chip filtering; directory → detail → Back; expand/collapse and filtering; return from a product; Saved search, removal and count; Search and Shop Detail cards with Quick View; Shop Card strips unchanged; bottom-bar clearance and full-screen exceptions.
   - Signed-in checks use stubbed sessions and read-only live data; no saves, orders or writes to the live database.
   - Not possible from here: real Android app and physical tablet checks.

## Data limits I will report, not work around

- Subcategories exist only for Food, Groceries, Fashion and Phones; names are the real ones, not the Stitch examples.
- 11 of 13 subcategories have no image. Their round tile will show the existing neutral category icon until an image is uploaded in Admin. I will not generate or borrow images.
- With 8 public products, most categories show the existing empty state. The 3 uncategorised products appear only under All on Home.

## Technical details

- `src/components/site/cards.tsx`: `ProductCard` restyled as the single shared card (`hideShop`, `onOpen` kept); shared grid class in `styles.css`. `shop-feed-card.tsx` tiles untouched.
- `src/lib/domain/mobile-home.ts` + new pure helper for category selection → category IDs (main = itself + children, sub = that child), with tests; Home search gains optional `category` / `sub`.
- `src/lib/catalog.ts`: optional page size (30 on Home and Category Detail) and a head-only exact count using the same filters.
- `src/routes/index.tsx`: one responsive Home; loader pre-fills categories, banner and first product page.
- `src/routes/categories.tsx`: directory when no `category`, detail otherwise; search params `category`, `sub`, `q`, `filters`, `sort` (all optional); reuses `catalogQuery`, the filter sheet and sort control. `categoryShopFeedQuery` stays in place, unused.
- `wishlist-content.tsx`: heading row, local search, shared grid.
- `shell.tsx`, `desktop-tools.tsx`, `styles.css`: headers (page-supplied Back/title slot and search scope), five-tab `BottomNav`, footer; one custom breakpoint variant for the app/desktop switch, applied to shell, bottom clearance and the phone chat rule. `mobile-shortcuts.tsx` and its test removed.
- `dict.ts`: new short labels (Subcategories, View all (N), Show less, item count, category/saved search placeholders, shortened footer text) in both languages.
- Update affected tests, `AGENTS.md`, `roadmap.md`.
