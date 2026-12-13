# A–E preview review

## Checked

- 231 tests passed in 38 files (project test command, two workers).
- Latest build entry: build OK.
- Actual browser checks at 390 px and 1280 px in Myanmar and English: shop header/About expansion, category expansion with real empty subcategories, category detail, Home category rail, Contact/Terms/Privacy, deletion section and privacy/email links, no page-wide horizontal overflow, signed-out Chat return link.
- Actual browser checks at both widths: Phone case search + Min 5000 + Max 7000 includes the 6500 sale item; Max 6000 excludes it. Shop has exactly one visible Filter; Apply and Add to Cart work. These actions read production catalog but only change the browser cart—no orders/messages/stock writes.
- Dark category screenshots captured at both widths. No full dark-mode audit claimed.
- Guest preview component fixtures: pickup without address; delivery requires address; private summary omits customer details; Call shop only with shop phone. Domain fixtures cover two-open-order cap and same-request replay.

## Remaining blockers and limits

- Public shop category query returns permission denied for is_shop_owner. No live grant changed. A review-only minimal helper-grant SQL file is staged; real public chips and real category/search/filter combinations require approval. All remains visible, and a retry notice is shown rather than bypassing access control.
- Full authenticated sign-in→shop-chat reopening was not tested against live accounts. Exact safe return URL and its validator were checked. Opening chat can create a conversation, so no live signed-in write was attempted.
- Copy shop link is added, but not exercised in a real merchant session. Current browser tests are signed-out; merchant fixture integration beyond existing tests is not claimed.
- Full deletion implementation is partial staged SQL and review documentation only: no real deletion, session/storage removal test, migration execution or owner/staff handover. The current deletion warning now describes actual limited behaviour. Proposed 30-day-after-resolution retention requires owner review and explicit dispute-resolution/access handling.
- Guest checkout is not exposed in production Checkout. Fixture-only UI has no network calls and no working private link. SQL is staged only, with server-only functions and a default-off switch. Migration concurrency, RLS, stock/replay, regular checkout compatibility and final server wiring are unverified.
- Terms/Privacy remain conspicuous drafts. Refund/return windows, eligibility/cost rules and retention remain undecided. Visitor analytics enabled/click tracking enabled were read; no consent banner exists. Hosting/provider descriptions are draft disclosures, not legal-compliance claims.
- Earlier deletion brief could not be recovered by history lookup; the current explicit five answers are the source of the detailed deletion review.
- No Android Chrome or installed Android device was run; no APK rebuilt, emails sent, SQL applied, or release deployed.

## Screenshots

Actual preview captures were viewed during this run: shop/About on mobile, category directory with expanded empty subcategory on desktop, plus phone/desktop captures of category detail, Home categories and Contact/Terms/Privacy in both languages. Missing/slow private merchant images remain genuine assets; no reference artwork or demo products were inserted.
