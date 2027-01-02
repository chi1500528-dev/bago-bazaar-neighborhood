# Product options · local release review

## Operational boundaries

- Save a product first. For a new listing keep it hidden while configuring it. Edit as the owner, choose Variants & add-ons, generate combinations and save options separately. Use saved product photos. Attribute reuse remembers the last set on this browser per shop. Prices on combinations are final before add-ons. Discovery cards still use the base price, so set it to the intended starting price.
- Up to four axes and 100 combinations, 12 groups and 30 options per group. Group bounds count units per purchased item. Set minimum to zero for optional choices. For a free choice set price to zero. An explicit cost of zero means no cost. Blank cost on any selected component keeps the combined cost unknown.
- Pools belong to the shop. Select an existing option to share its inventory. Editing a shared option changes it everywhere. Tracking mode is fixed after creation. Disable an option to suspend it. Existing combinations keep their identities and attributes. Zero stock prevents sale until replenishment or return.
- Parent stock is derived for variants. Use the owner editor for variant counts. Parent stock adjustments and CSV stock updates that disagree with the sum fail. CSV and label printing remain base-product workflows. Staff can sell through existing POS grants, without access to component costs or pool editing. Variant scan opens the configured picker for confirmation. Existing unpaid drafts and carts for newly configured items need reselection. Existing guest payload and line-count limits still apply.
- A simple product with open orders or completed, returnable POS sales cannot be converted directly to variant stock. Use a separate listing. This avoids assigning an old return to an invented combination. Add-on-only products retain parent stock.
- Checkout deducts immediately. The normal cancellation or returned POS void restores from the saved selection inside the status transaction. A separate standalone refund API was not found. Never manually restock after a successful cancellation or returned void. Manual POS modifiers remain ticket-level extras, separate from item-level options.
- The original sale labels, component quantities, identifiers, prices and combined owner-only cost are saved. Existing reports use the configured line label and total. There is no new component-level cost report or backfill.

## Review and rollout after separate approval

1. Test with a recent isolated restore and compare deployed definitions and grants for place_order, place_guest_order, pos_checkout, staff_access.sell, staff_workspace_v1, cancellation and void functions, and the existing sale_line_costs and reporting triggers. Check for other direct inventory-writing functions and confirm that the private schema is outside the exposed schemas. Verify backup and restore before release.
2. Review supabase/pending/product-choices.sql. It uses the existing function definitions and replaces matching blocks within one transaction. Marker checks catch missing blocks but cannot detect every semantic difference. Review the resulting definitions in staging. Stop on any mismatch.
3. Apply the migration before the client because it selects new columns. Verify old simple-item paths, permissions and schema cache. Release the compatible web, server and any bundled Android client before enabling configured products. Older clients cannot submit selections. The server rejects missing selections. Keep existing Guest Checkout and private media settings.
4. Rehearse a configured sale, cancellation, returned void, replay and permission revocation in staging. Monitor rejected or stale carts, component stock, ledger reconciliation and failed checkouts.

## Rollback

Before adoption, roll back the client then run supabase/pending/product-choices.rollback.sql only after checking the new private schema has no external dependents. This restores the saved definitions, removes the new triggers and columns and drops the empty configuration schema. It refuses populated configurations or changed definitions.

After adoption, retain the migration, stock guards and snapshot readers. Pause affected listings and POS activity, retain a compatible client for existing orders and returns, and forward-fix. Reconcile all open orders, pool quantities, unvoided receipts and pending retries before proposing a separate data-preserving reversal. Do not drop historical snapshots or restore the whole database over newer sales.

## Local validation

On Windows with local PostgreSQL binaries on PATH, run node scripts/test-product-choices.cjs from the repository. It initializes a disposable loopback cluster on port 55763 with synthetic auth identities and the relevant application SQL. It tests SQL directly. It does not simulate a hosted PostgREST deployment. Browser captures use a separate synthetic API.
