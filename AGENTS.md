<!-- LOVABLE:BEGIN -->

> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

<!-- LOVABLE:END -->

## Current continuation authority

- Develop from migration-free `406f924`; preserved Codex backend documents are reference-only — avoids callers requiring unapplied SQL.
- Current owner requirements override conflicting historical plans; use `roadmap.md` and `docs/project-knowledge.md` — avoids rebuilding completed work.

## Approved visual reference

- The mobile homepage at `8849201` is the final visual reference for the app. Its mobile rendering at `335ef76` is the current equivalent. These checkpoints supersede older conflicting visual instructions and mockups. Preserve the mobile homepage as approved.
- The 390 px Myanmar and English reference captures are in the local review folder `Bago Market Repair Review/screenshots/approved-homepage-full-page`.
- Use the same pale sage page canvas, white cards, existing primary green, local Myanmar and English fonts, and shared spacing, radii, shadows and controls across viewport sizes. Keep each page's layout and workflow, including the desktop homepage hero, category art and green footer.
- Keep scenic artwork inside approved content such as the homepage hero. The page canvas and areas behind footers use the shared theme without scenic artwork.

## Final shared design requirements


- Preserve the approved light-mode mobile and desktop Home at `8fdbd12`, including their artwork and layouts. Extend the approved floating mobile navigation to interior pages while keeping Home's navigation and the role-specific tabs, states and badges. Reserve only the clearance needed for the navigation, safe area and fixed actions. Keep Help, Contact, Terms and Privacy in Account, and keep the green desktop footer.
- Place the desktop filter beside the search field on Home and Search. The Home control is an approved exception to the desktop Home design freeze. Reuse the existing catalog filter sheet, URL state and sort controls. Preserve the keyword and applied filters on dismissal, and keep the effective-price backend draft separate.
- Use semantic theme tokens throughout light and dark modes. Dark mode follows the system preference. Use `#111A15` for the canvas, `#1D2A22` for cards, `#294536` for selected surfaces, `#006B2D` for brand actions, `#8BD4A4` for accents, `#EAF3EB` and `#A8B8AC` for text, `#35483C` for structural borders, and `#F5B323` for gold. Use stronger borders and appropriate text colors where contrast requires them.
- Use the approved transparent green-and-gold horizontal logo in the light header. Use the approved transparent ivory-and-gold `public/bago-assets/brand/bago-market-logo-horizontal-ivory.png` in the dark header and in both desktop footer themes. Keep the shared logo dimensions and home link. Render the artwork without a backing, outline or added wrapper padding. Preserve the source artwork, proportions, typography, app icon, favicon and homepage banner. Use no automatic color inversion.
- Use shared form controls, panels and notices for Address and Checkout fields, Order Details, merchant POS and Reports, and Administration tabs and Promotions. Preserve their business behavior and navigation.
- Review shared design changes in Myanmar and English on desktop and mobile, including dark mode. Verify mobile clearance, desktop filter behavior and light Home visual parity with focused checks before a review checkpoint.

## Architecture rules

- UI text lives only in `src/lib/i18n/dict.ts` (Myanmar default, English second); never hard-code labels — keeps both languages in sync and reusable by a future native app.
- Pure business rules (cart one-shop rule, totals, order status steps) live in `src/lib/domain/rules.ts`; the database functions `place_order` / `update_order_status` are the authority and must stay in sync — the browser is never trusted for money.
- Data is read via the browser Supabase client + react-query; access control is enforced by RLS, not by hiding UI.
- Images go to the private `media` bucket under `{userId}/...`; DB stores the path and `MediaImg` resolves signed URLs — public buckets are blocked on this project.
- Admin, merchant and shop-approval flags are guarded by the `shops_guard` trigger; merchants can never self-approve.
- Category fallback photos map by slug in `src/lib/category-images.ts`; real uploaded media always wins — keeps placeholder imagery swappable.
- `src/lib/domain/*` and `src/lib/i18n/dict.ts` stay platform-neutral (no DOM, React, Vite or Supabase imports) — a future Expo app reuses them as-is; see `docs/mobile-native.md`.
- Netlify self-deploys are configured only via `netlify.toml` (`NITRO_PRESET=netlify`, publish `dist`); keep `vite.config.ts` preset-free so Lovable hosting stays on its default target.
- Browser Supabase traffic (REST/Auth/Storage) is rewritten to the same-origin relay `/api/public/sb/*` by `src/lib/sb-relay.ts` — `*.supabase.co` is blocked on many Myanmar networks; the relay forwards the caller's own key/token so RLS stays the authority. Realtime (websocket) is not relayed.
- Native Android/iOS apps are a Capacitor shell (`capacitor.config.ts`) loading the published site via `server.url` — the app is SSR and needs the live server + relay; see `docs/capacitor.md`.
- Preserve current Google Cloud VPS/Caddy/Bun/Nitro `node-server` hosting; Netlify/Cloudflare are alternative/historical targets — protects owner-managed deployment.
- Public pages (home, shop, product, category) pre-fill catalog data in route loaders via shared queryOptions in `src/lib/queries.ts` + `warm()` (time-capped) and SSR query hydration — first paint shows products without extra round-trips on slow Myanmar networks.
- Shop owners (`merchant` role) are sent to `/merchant` once per browser session from `/`; the dashboard uses `?tab=` sub-pages, not separate route files — keeps one owner screen simple.
- Shop-owned categories live in `shop_categories` (marketplace `categories` stay admin-only); renamed shops get a new slug and old slugs resolve via `shop_slug_history` (trigger-managed).
- Product onboarding rules (form validation, CSV parse/match, description draft) live in `src/lib/domain/products.ts`; the `products_validate` trigger re-checks sale price and blocks showing price-0 products — UI never silently fixes owner input.
- Every `products.stock` change is logged to `stock_movements` by the `products_stock_ledger` trigger in the same transaction; DB functions label it via transaction-local `bm.stock_reason`/`bm.stock_ref` — no path can change stock without a ledger row.
- In-store sales (`pos_sales`) are written only by `pos_checkout`/`pos_void_sale` (security definer, server-priced, idempotent); browsers only read them. Preview and the live VPS share one production database, so stage risky SQL for review before applying.
- Shop reports read only via `pos_report_range` / `orders_report_range` (security definer, owner/admin, Yangon half-open days); report rules + PII-free CSV + receipt settings normalization live in `src/lib/domain/reports.ts` — DB stays the money authority and exports never carry customer contact data.
- SQL awaiting owner review is staged in `supabase/pending/` (never auto-applied); it moves to a real migration only after approval — preview and live share one database.
- Phase 3 stock receiving, corrections, cost snapshots and profit labels live in `src/lib/domain/stock.ts`; gross profit is claimed only on lines with a known cost snapshot and net profit is never computed without expense data.

- Merchant navigation defaults to Sell and keeps the existing query-param tabs; mobile checkout shares the desktop controls in a sheet so checkout logic cannot diverge.
- Fixed phone checkout bars use the shared shell bar dimension tokens, including safe-area insets, so the bottom navigation never overlaps them.

- Shared controls and surfaces use semantic CSS tokens. The final mobile homepage keeps its always-visible search row and floating navigation.

- Shop address deduplication is presentation-only in `src/components/site/address-label.ts`; never rewrite the saved merchant address to tidy repeated locality names.

- Decorative artwork roles are centralized in `src/lib/branding-assets.ts` with same-origin responsive sources; categoryImage remains a backward-compatible fallback, and custom private media uses MediaImg — future appearance overrides must not bypass media authorization.
- Homepage presentation selection lives in platform-neutral `src/lib/domain/home.ts`; retain existing query priority and food/non-food allocations without inventing popularity.

- Homepage layout variants are opt-in on shared sections and shop cards; keep transactional spacing and shared navigation dimensions unchanged so presentation updates cannot obstruct checkout.
- Public catalog reads share `catalogQuery` and ProductBrowser for shop/category/search scopes, with visibility guards, unique-ID ordering and pagination; saved township preferences never constrain these reads. This avoids storefront truncation and preserves address preferences.
- Mobile catalog filters edit a draft until Apply; dismissing the sheet never changes applied filters. This keeps cancellation safe.

- Shared action, heading and price styles use separate theme tokens with dark overrides; local real font weights preserve bilingual hierarchy.

- AccountLayout is spacing only; Account owns links, badges and sign-out; customer order pagination is user-scoped with stable date/ID order.
- POS safety, draft + inventory filter rules live in `src/lib/domain/pos-session.ts`; PosSell's router blocker holds staff only for a saving/uncertain sale, so no sale is dropped silently.

- (Dec 22, 2026) Desktop layout only via the `desk` variant (≥1024 px, never with `<html data-native-app>`); `ProductCard` + `.product-grid` on every full customer grid; page-scoped search via `ScopedSearch` — supersedes older Home/floating-nav rules; the Android app stays app-style.
