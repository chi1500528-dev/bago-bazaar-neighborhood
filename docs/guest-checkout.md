# Guest checkout pilot — review only

The Copy shop link control is active for approved shops. It copies the public canonical shop URL, never a private merchant URL. Guest checkout remains off and is not wired into Checkout. `GuestCheckoutPreview` is a fixture-only UI with a conspicuous sample notice; it cannot place an order or produce a working private link.

## Staged design

- `supabase/pending/guest-checkout.sql`: nullable customer ID, hashed private token, admin-only shop switch defaulting off, server-only placement/status functions, no public table grants or loosened policies. Only the agreed Aye Myit Tar pilot should be enabled after rollout approval.
- The app server must also enforce the agreed pilot shop ID; the SQL switch alone does not scope all enabled shops to the pilot.
- At most two unfinished orders per normalized phone per shop. Completed/cancelled do not count; same-key replay comes first and consumes no extra slot. Stable phone normalization and deterministic product locking are required for concurrent requests.
- Tokens: server-generated cryptographic random code (at least 32 random bytes), hash only in the database. Never log the raw token. Future private status responses must be no-store/noindex with no-referrer headers and no visitor tracking on that page. Nothing like this is exposed today.
- Status returns items, total, fulfilment, status, shop name and only a public shop phone when provided. No customer name, phone, delivery address, note or account data. A public order number is not access authority.
- The merchant calls to confirm; no automatic call/text. Lost link or cancellation requests go to the shop; no new cancellation policy.

## Rollout blockers

Separate migration approval, isolated database tests, safe caller wiring and generated schema types, merchant guest labels, regular checkout and report compatibility, guest privacy wording, concurrency/replay/stock tests and backup/rollback review. Reconcile account-deletion anonymized orders with the guest/customer identity constraint. Preserve pending checkout-price-and-replay and moderation drafts separately; no guarantee is claimed from unapplied SQL.

Fixture tests cover contact requirements, two-order cap, replay and private-status projection. They do not establish actual database concurrency, access permissions or stock deduction. Android Chrome and installed Android remain untested.
