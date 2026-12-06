# Independent administrator product moderation — review only

## Prepared, not active

Draft: `supabase/pending/admin-product-moderation.sql`. No SQL has been executed and no application queries, controls, generated types or dictionary entries have changed. Receipt Settings/preview and the improved new-shop ShopForm presentation are accepted; physical printing remains pending.

## Proposed database change

- Add `products.is_approved`, non-null and initially `true`, preserving all existing records. This does not infer which historically hidden products were hidden by administrators versus merchants; that distinction is not present in existing data.
- Keep merchant `is_active` unchanged. An administrator can change approval; non-admin inserts start approved and non-admin updates retain the previous approval, including inventory/stock operations.
- Public product SELECT requires merchant visibility, administrator approval and a public shop. Existing owner/admin policies continue to allow product management and physical POS.
- Private media's public-read helper checks approval for product images. Existing owner/admin access and authorized historical order-image access remain intact. Already-issued signed URLs can remain usable until their existing expiry; this migration does not revoke them.
- A **BEFORE INSERT trigger on online `order_items`** rejects restricted products with the existing `PRODUCT_UNAVAILABLE` error, holding a product row lock until transaction completion. A rejection rolls back the whole checkout, including prior stock changes, order rows, ledger entries and cost snapshots. No trigger is attached to POS sale items.

## Preserving Codex checkout safeguards

The additional order-item guard replaces the proposed edit to `place_order`: it is a small, independent enforcement point that avoids replacing any checkout function body. Neither the current pending checkout draft nor the complete preserved Codex branch is edited. Their transaction locks, quoted-price checks, replay/digest logic, grants and stock handling remain as they are. An already-committed checkout replay must still return its original outcome, not create a new purchase or decrement stock again.

Both current and Codex `place_order` insert into `order_items` in their own transaction. The guard therefore remains effective if the newer Codex function is installed later; no special migration ordering or reapplication is required for that function replacement. Future checkout implementations must retain this transactional insertion path.

## Approval boundary and subsequent activation

Only preparation is completed. SQL execution and column-dependent application changes remain blocked on owner approval. Before activation, review the draft against the then-current policies/helper definitions and perform focused database checks using an agreed method; no additional infrastructure has been provisioned or requested.

After approved rollout, the application needs separate activation:

1. Administrator controls and filters use `is_approved`, with merchant listing shown independently.
2. Merchant product management retains `is_active` and shows a read-only moderation notice.
3. Every customer-facing product read explicitly filters approval, including public pages visited by signed-in merchants/admins (their management RLS intentionally permits restricted products). Cart/checkout handles `PRODUCT_UNAVAILABLE` without changing recovery or POS.

Until then, the existing administrator visibility control is unchanged and independent moderation is **not available** in the app.

## Focused checks

The draft's static regression tests protect the additive default, administrator-only guard, public visibility predicate, media predicate, transactional online rejection and absence of POS/checkout-function replacements. These checks do not execute SQL or establish runtime database correctness.

At approved rollout, check: merchant insert/update cannot change approval; administrator moderation does not change `is_active`; customers cannot read or buy restricted products; owner/admin management still works; multi-line rejection leaves order/stock/ledger unchanged; POS sales of restricted products succeed; existing checkout replays return their original outcome; concurrent moderation/checkout serializes under product locks. Recheck the same restriction with the Codex checkout candidate when its separate rollout is approved.

## Recoverability

The draft is transactional: failure before commit leaves the database unchanged. For a later client rollback, keep the additive column, decisions, guards and public-read restrictions. Do not reset approval flags or drop enforcement, which would republish restricted products. Do not overwrite `place_order`, delete inventory or undo committed sales/orders. Any enforcement removal or backup restoration is a separately approved decision under the existing backend safety checkpoint.