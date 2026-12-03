# Customer Storefront & Shopping Discovery — verification

## Implemented

- Integrated supplied desktop/mobile homepage artwork; compact category and shop rails with keyboard focus, touch scrolling and desktop arrow controls. New Arrivals, featured shops, separate food shops, promotions and Discover More retain their existing selection logic.
- Categories use landscape artwork on desktop and flexible thumbnail rows on phones; real subcategory links remain accessible. No counts or categories invented.
- Shared public catalog reads no longer use township preferences. Saved `bm.township` remains unchanged.
- Organized desktop filter sidebar and draft-based mobile sheet: Apply commits selections, Clear All edits the draft, dismissal cancels. Existing price/stock/delivery/pickup/category filters and sort remain server-side.
- Shop-specific search/category filters and paginated reads use the same public catalog query, removing the storefront's 60-product ceiling. Public visibility conditions remain required; ordering includes a unique ID tie-breaker and displayed pages deduplicate IDs.
- Shop branding/contact information, product gallery, readable pricing, quantity controls, messaging and sticky purchase controls retained and polished. No new unsupported reviews, ratings, guarantees or Follow actions.

## Modified files

- `src/lib/catalog.ts` — shared catalog query and pagination.
- `src/components/site/browser.tsx`, `scroll-rail.tsx`, `artwork.tsx`, `cards.tsx` — reusable browsing and presentation.
- `src/routes/index.tsx`, `categories.tsx`, `c.$slug.tsx`, `search.tsx`, `shops.$slug.tsx`, `p.$id.tsx` — six approved shopping pages.
- `src/lib/i18n/dict.ts`, `src/styles.css` — bilingual labels and semantic presentation.
- `src/test/browsing.test.tsx`, `AGENTS.md`, `roadmap.md`, this report — tests and documentation.

## Visual verification

Playwright captured 84 page screenshots: six pages × both languages × 320, 360, 390, 768, 1024, 1280 and 1440px. Language hydration and visible image loading were awaited. The final matrix found no horizontal document overflow or browser runtime errors. Representative mobile/desktop screenshots were visually inspected against the previously reviewed references; all 84 screenshots were captured, not all individually inspected.

| Page             | Observed result                                                                                                                                                        |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Homepage         | Feathered integrated banner removes the hard desktop image edge; mobile retains shopper face and branded bags. Category rail and shop tiles are compact.               |
| Categories       | Landscape desktop cards and compact phone rows replace the former tall blank cards; long Myanmar names wrap.                                                           |
| Category landing | Artwork header and wrapped subcategory links; sparse real shop/products layout remains truthful.                                                                       |
| Search           | Desktop sidebar and phone filter controls fit; actual empty results exercised with a high minimum price.                                                               |
| Shop             | Real banner/logo/contact details; scoped search returned the Philips product through the UI. Missing/still-loading media was also encountered during initial captures. |
| Product          | Real photograph displayed without cropping/distortion; desktop purchase block and mobile sticky bar inspected, including at 320px above bottom navigation.             |

The supplied desktop artwork itself excludes the shopper's face; no face was generated or reconstructed. On small phones Myanmar copy can grow the banner beyond the nominal compact height rather than clipping text. Sparse production data means the featured section has only the available shop, not invented filler.

## Functional and automated checks

- Existing suite: **65 tests passed across 10 files**.
- Changed-file lint: **zero errors**, two pre-existing Fast Refresh warnings in `cards.tsx`.
- Mock-only browsing tests verify a 73-product shop remains accessible beyond item 60, ID ordering, shop-category conditions, base-price sort, public visibility conditions and township independence.
- Mock-only mobile filter test verifies draft cancellation, Apply, and cancellable Clear All.
- Real UI read-only/local-state flow verified mobile filter cancellation/application, empty results, shop search and Add to Cart followed by the cart readback at 88,000 MMK. Saved location remained unchanged.
- Automatic preview compilation/typecheck telemetry most recently reports **build OK**. Manual TypeScript and production/Nitro builds were **not executed**, per environment policy; published runtime compatibility is not claimed.

## Remaining limitations

- Price filters/sorting retain the existing base `price` column across complete paginated results, not the discounted effective selling price. A later reviewed backend expression is needed.
- On Sale filtering is deferred: non-null/positive sale prices alone do not prove `sale_price < price` and match the domain discount rules.
- No production shop with more than 60 visible products was available: that edge was verified with mocks, not invented production rows.
- Authenticated wishlist persistence and merchant/customer messaging writes were not exercised. Wishlist control wiring and existing cart/domain tests remain preserved; no claim of signed-in wishlist verification.
- Forced network-error recovery and every possible missing-image/gallery variant were not individually reproduced in the browser.
- The 15-credit allocation is a target, not a verified spending total.

## Protected scope

No database schema/data changes, migrations, generated artwork, authentication/relay/POS/inventory modifications, deployment settings or VPS changes. No real order, sale, account, message or stock transaction created. Only browser-local cart state was changed during purchase verification. Future packages remain listed in the roadmap.
