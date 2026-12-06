> **Historical plan — superseded wherever it conflicts with the current owner-approved requirements.** See `AGENTS.md`, `roadmap.md`, and `docs/project-knowledge.md`. This plan is not active build approval.

# Homepage redesign (from the uploaded brief + mobile mockup)

## What already exists (checked)
- Hero banners: `promotions` table with title/subtitle (MY+EN), one image, link, start/end dates, active, sort. Admin "Promotions" tab already edits it. Missing: button text, separate mobile image.
- Categories: `categories` with image, sort, active. Admin tab exists. Missing: a separate "show on homepage" switch.
- Featured shops: `shops.is_featured` on/off from admin. Missing: priority and display dates.
- No ratings data and no notifications table exist. Per project rules, no ratings are shown and nothing is invented.
- The notification bell from the mockup is left out: the phone header shows only the logo and the wishlist heart.

## Phase A — homepage look (no database change)
1. Background: soft green-white tint (CSS only) behind the homepage.
2. Header
   - Desktop: logo, wide search, Categories, language, wishlist, account, cart. Sticky.
   - Phone: logo + wishlist on row one, full-width rounded search below (the brief asks for two rows; this replaces the current single-row search swap on the homepage).
3. Hero carousel from active promotions: text over image (never baked in), auto-rotate, swipe/arrows, pause on touch/hover, dots, whole banner clickable. CSS fallback banner with "Every shop in Bago, every product you need." when none exist.
4. Shop by category: real categories, 4 visible on phone with swipe, 8–11 on desktop, "See all →".
5. Featured shops carousel: all featured, active, approved shops, rotated fairly (start position shifts each visit, no repeats in one view), dots, "See all →". No stars.
6. Popular products: mixed across shops (round-robin by shop over the existing ordering), 2 columns phone / 3–5 desktop, card with heart, name, shop name, MMK price, stock badge, Add to cart.
7. New arrivals: newest products, mixed shops, skips ones already shown; hidden when empty.
8. Discover more: paged "Load more" (24 at a time) with loading and end states, no repeats.
9. Bottom navigation (phone only): floating white pill, pale-green active item with underline, live cart badge, safe-area spacing.
10. Footer: green multi-column on desktop with existing links; hidden on phone.
All text through the Myanmar/English dictionary. Checked at 320/360/390/768/1280 in both languages.

## Phase B — admin homepage controls (needs database change, staged for review first)
Draft SQL into `supabase/pending/` only, explain it in plain words, apply only after approval:
- `promotions`: add button label (MY/EN) and mobile image.
- `categories`: add `show_on_home`.
- `shops`: add featured priority + featured start/end dates.
- New `homepage_settings` (single row, admin-write, public-read): section on/off + order, background image + opacity.
Then extend the existing admin tabs (no second dashboard) with a "Homepage" tab: background, section toggles/order, featured shop list with priority/dates, and banner preview. Images go to the existing private media bucket.

## Not changed
Cart, checkout, orders, auth, merchant, POS, stock and reports logic; routes; existing data.

## Technical details
- Product mixing helper in `src/lib/domain/home.ts` (platform-neutral) with unit tests: no shop dominates first rows, no duplicates, rotation offset.
- Carousel follows the auto-advancing-content skill (reduced-motion respected).
- Loaders keep using `src/lib/queries.ts` + `warm()`; Discover more uses an infinite query with `range()`.
