# Customer Shopping & Account verification

## Delivered

- Shared desktop customer navigation preserving role-dependent shop/admin entry points, badges and sign-out.
- User-scoped wishlist clear-all with confirmation, cancellation, failure handling and both wishlist cache refreshes.
- Compact cart with existing one-shop behavior and unchanged merchandise calculations.
- Expandable mobile checkout sections, missing-information focus, retained delivery drafts, and duplicate-submit prevention. Existing order RPC, payment choices, success navigation and saved-address behavior remain unchanged.
- Customer order pagination and complete existing status groups, including preparing, ready and out-for-delivery. Stable date/ID ordering and customer scope.
- Account/address/auth/recovery and shared order-detail presentation improvements, preserving merchant actions.
- Existing supplied hero/background artwork and primary-green footer; local bilingual typography.

## Checks

- `bunx vitest run --maxWorkers=2`: 73 passing tests across 13 files.
- Changed-file ESLint: exit 0, no errors or warnings.
- `git diff --check`: clean.
- Automatic preview compilation: build OK. Manual project TypeScript/production build commands were not run because environment policy prohibits them.
- Playwright captured 42 public homepage/auth/recovery screenshots and 98 isolated mocked customer screenshots: Myanmar/English at 320, 360, 390, 768, 1024, 1280 and 1440px. No horizontal document overflow; isolated customer run reported no runtime errors. Representative mobile/desktop screenshots visually inspected.
- Isolated browser checks exercised cart quantity/readback, wishlist clear cancellation/confirmation and checkout missing-information focus. The wishlist DELETE was intercepted and fulfilled locally; it never reached Supabase.
- Mock component tests verified duplicate checkout submission blocking, success-only cart clearing, error cart retention, delivery/pickup draft retention, and user-scoped wishlist confirmation/cache refresh. Pure query tests verified complete status groups, customer scope and pagination offset.
- Footer computed background matches primary green; marketplace artwork opacity is 0.6.

## Safeguards and limitations

No migrations, production data changes, deployment, artwork generation, real orders, POS sales, inventory changes or customer messages. Browser customer state/data were isolated fixtures, not a real authentication session. Signed-in production customer/account access and hosted auth settings remain unverified: the user-managed Supabase project cannot mint a preview session. No credentials were requested. Existing server/RLS/relay and money authorities were not changed.