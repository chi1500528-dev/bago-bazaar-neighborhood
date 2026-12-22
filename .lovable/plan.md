# Home and Marketplace navigation redesign

Scope: the Marketplace Home page, the shared Marketplace header, bottom bar and desktop footer. Nothing else is redesigned. No database, SQL, policy, permission, checkout, Guest Checkout, pricing or stock change. Nothing is published or deployed.

## What I confirmed in the current code and data

- Home (`/`) today: phones show the four shortcut tabs, the banner and shop-grouped cards; desktop shows the category row above the banner, then shop cards. Phone and desktop are two separate trees switched in JavaScript at 768 px.
- The Shops page is Home with `?tab=shops` (All / Featured / Following). Categories is `/categories`. Saved is `/wishlist`.
- The bottom bar is the floating four-icon pill: Home, Chat, Cart, Orders. It is hidden on a loaded product page and while a chat conversation is open.
- Phone header shows only Workspace and Account. Desktop header order is Logo, Shops, search, [Orders, Saved, Cart], Chat, Workspace, Account. There is no Categories button.
- The footer has an Account & Settings link and a three-column left-aligned layout.
- Marketplace taxonomy (read-only check of the live data): 29 main categories, 13 subcategories. Only four main categories have subcategories: Food (Myanmar Food, Rice & Curry, Snacks, Drinks), Groceries (4), Fashion (4), Phones (1).
- 8 public products exist right now: 4 in Baby, 1 in Food, 3 with no Marketplace category.
- The public product query already supports category filtering, visibility rules and paging before the page limit.

## Layout rule for devices

- App-style (bottom bar, compact header, no green footer): every phone and tablet, including touch tablets in landscape up to 1279 px wide.
- Desktop style (horizontal header, green footer, no bottom bar): 1024 px and wider with a mouse/trackpad, and everything from 1280 px.
- One fluid page for all sizes, replacing the two separate Home trees.

```text
Phone / tablet                      Laptop / desktop
[Logo        Saved Orders WS Acct]  [Logo Shops Categories [  search  ] (Saved Cart Orders Chat) WS Acct]
[ search ............... filter ]   [ compact banner ]
[ compact banner ]                  [ All  o  o  o  o  o  o  o  o   > ]
[ All  o  o  o  o  -> ]             [ All | chip | chip | chip ]   (only when real subcategories)
[ All | chip | chip -> ]            [ card card card card card ]
[ card ][ card ]                    [ green compact footer ]
[ Home Shops Cart Chat Categories ]
```

## Steps

1. Phone and tablet header
   - Logo left; Saved (with count), Orders, Workspace, Account right, using the existing approved icons, 44 px tap areas, no backing circles.
   - Workspace keeps its current rule: hidden for guests and customer-only accounts; same menu and destinations.
   - Saved count stays hidden for guests, while loading and at zero. Guest Account keeps its current sign-in menu.
   - Compact rounded search with the existing filter sheet under the logo row on Home (and Categories, as today).
   - Remove the four shortcut tabs from Home, Shops and Categories. The pages and the `?tab=saved` address keep working.

2. Bottom bar
   - Full-width fixed bar, five tabs in order: Home, Shops, Cart, Chat, Categories, with short Myanmar/English labels and green active state.
   - Home → `/`; Shops → `/?tab=shops`; Cart → `/cart`; Chat → `/messages`; Categories → `/categories`.
   - Cart count and unread Chat count kept. Safe-area padding; page content gets matching bottom clearance.
   - Keep the exceptions: hidden on the full product page and on an open chat conversation; checkout and cart action bars sit above it as now.

3. Desktop header
   - Order: Logo, Shops, Categories (opens the Categories page), flexible search with filter, one compact group Saved / Cart / Orders / Chat, then Workspace and Account.
   - Counts, destinations, role visibility and sticky behaviour unchanged.

4. Home content
   - Order on every device: banner → main category bar → subcategory chips (conditional) → product grid.
   - Banner: same artwork, animation, headline and button; only its height is made compact.
   - Category bar: All first and selected by default, then the real main categories with the approved round thumbnails and label below; green ring on the selected one; horizontal scroll; end arrow on desktop.
   - Selecting a category filters Home in place and is kept in the address (`/?category=food`), so Back and reload keep it.
   - Subcategory chips appear only when the selected main category has real Marketplace subcategories; first chip is All; changing the main category resets it.
   - Shop-grouped cards leave Home only. Shops, Featured, Following and Saved views are untouched.
   - The existing desktop Promotions strip stays below the grid, shown only when an active promotion exists.

5. Product grid and card
   - Real public products from all eligible shops, newest first, loaded in pages with the existing "More" button, loading, error and empty states.
   - Columns: 2 on phones, 3–4 on tablets, 5 at 1440 px, 6+ on wider screens. Fixed track sizes, so one or two results keep normal card size from the left.
   - New compact Home card: thin border, rounded, square inset image (real photo, existing fallback), heart top-right without a circle (same instant save and rollback), discount and out-of-stock badges only when true.
   - Shop icon + shop name on one line, product name on one line, green price on one line, each with ellipsis; full names kept in accessible labels and tooltips. The original price sits on the price line so heights never change.
   - Full-width green pill Add to Cart pinned at the same level, 44 px touch area, disabled for out-of-stock. Image/name → product page; shop name → shop page.
   - Search, Shop pages, Categories and Saved keep their current cards.

6. Desktop footer
   - Compact green footer: logo directly on green with a shortened description (left); About, Contact, Help/FAQ (center); Terms, Privacy, Register as a merchant (right); thin divider and centered copyright.
   - Remove only the Account & Settings link. Not shown on phones and tablets.

7. Checks
   - Screens at 320, 360, 390, 768, 1024, 1280, 1440 and 1920 px in Myanmar and English, light and dark.
   - Guest, customer and merchant header visibility; Saved and Cart counts; category and subcategory filtering; one-line card labels; equal card heights; bottom-bar clearance; open chat and product page exceptions.
   - Signed-in checks use stubbed sessions and read-only live data; no orders, saves or database writes.
   - Not possible from here: real Android WebView and physical tablet checks; I will say so.

## Data limits I will report, not work around

- Subcategory chips can only appear for Food, Groceries, Fashion and Phones. The chip names come from the real data, so they differ from the Stitch examples (no "salads").
- With 8 public products, most categories will show the existing empty state. The 3 products without a Marketplace category appear only under All.

## Technical details

- `src/lib/domain/mobile-home.ts`: add optional `category` and `sub` slugs to Home search; pure helper that maps a selection to category IDs (main = itself + children, sub = that child), with a test.
- `src/lib/catalog.ts`: optional page size on `catalogQuery`; Home uses 30. Reuses existing visibility filters and stable ordering.
- `src/routes/index.tsx`: one responsive Home; loader pre-fills categories, banner and the first product page instead of the discover shop feed.
- New `home-category-bar.tsx` and `home-product-card.tsx`; `mobile-home.tsx` keeps the Shops/Featured/Following/Saved views and Quick View for them.
- `shell.tsx`, `desktop-tools.tsx`, `styles.css`: headers, five-tab `BottomNav`, footer; one custom breakpoint variant for the app/desktop switch, applied to the shell, bottom clearance and the phone chat rule. `mobile-shortcuts.tsx` and its test are removed.
- `dict.ts`: shortened footer description and any missing short labels, both languages.
- Update affected tests, `AGENTS.md` (Home/navigation rules replaced by this decision) and `roadmap.md`.

## Optional ideas (not included)

- Use the new compact product card on Search, Shop, Categories and Saved too.
- Use the Home product page size on Search for even rows.
