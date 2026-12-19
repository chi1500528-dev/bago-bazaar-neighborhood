# Staff workspace · existing Bago Market accounts

This branch supersedes the invitation prototype at 16c6ac5 and the separate login prototype at 71f8021. Keep both as references only. Do not install either earlier migration. No Staff mail credentials, invitation service, account creation, new login or password store are needed.

## Owner and employee

1. The employee registers through normal Bago Market sign-up and verifies their email, or uses an existing verified account.
2. The verified owner of an active approved shop opens My Shop → Staff → Add Staff Member. Enter a display name and exact Gmail address. All seven permissions start off. Save creates an active membership immediately.
3. The employee uses their normal sign-in and chooses Staff Workspace for the assigned shop in the existing switcher. Refresh or return to the window to pick up a new assignment. An active member without permission sees an access notice.
4. Remove a permission to deny that operation, or disable the membership to remove the workspace. Re-enable the existing membership to restore access. Neither operation changes normal account privileges, credentials or other shops.

## Access boundary

PostgREST validates the ordinary session. The security-definer function checks auth.uid() and the current verified account. Only a matching owner can list or change staff. An add uses lowercase, trimmed, exact Gmail matching without alias expansion. The owner sees only submitted identity fields, membership ID and access settings. Missing and unverified addresses give the same setup message. There is no search or lookup endpoint. Successful addition necessarily confirms that the address matched. The owner limit is 30 attempts per hour including failures, inherited from the earlier abuse safeguard.

A unique shop, issuing owner and account constraint handles duplicate and concurrent saves. Disabled accounts cannot be silently reactivated by another add. Access follows the linked account ID. The email displayed is the original owner entry. Verify the address carefully before saving because no employee acceptance step occurs. An ownership change invalidates prior grants.

## Permissions and exclusions

Each grant starts off and is separately editable. The switcher lists active memberships. A person may have different permissions at different shops.

| Grant | Staff actions | Excluded |
|---|---|---|
| View Online Orders | Paginated summaries, item lines and totals | Addresses, contact details and status changes |
| Manage order status | Minimal queue with number, fulfillment method and current status. Confirm, mark ready or out for delivery, complete. Existing Preparing orders can advance. | Full order summaries, cancellation, refunds, arbitrary transitions |
| Counter POS | Find active items by name, barcode or SKU. Sell available stock using the existing payment methods. | Voids, refunds, bulk adjustments and sales administration |
| Products | Update existing product name, description and positive base price above any sale price | Creation, deletion, visibility, promotions, media, SKU, cost and stock changes |
| Stock | View counts and record a physical count correction with optional note | Receiving, cost changes, loss or damage write-offs and imports |
| Reports | Completed POS and online merchandise counts and totals by Myanmar calendar day. Online totals use completion time and exclude delivery charges. | Profit, cost, exports and individual transaction details |
| Chat | Read existing customer threads and send plain text replies with the actual account ID. Personal threads with the same shop stay in the customer's own inbox. | Initiating conversations, attachments, read-state management, deletion and moderation |

No Staff grant allows membership management, settings changes or global role edits. Personal customer, merchant-owner and Admin rights remain independent. Use Refresh to re-read tools and content. Revocation denies the next protected call, including replay. It cannot recall information already displayed. No background subscription or forced logout is required.

## Database and recovery

The public RPC resolves the shop, locks the active membership and dispatches only named actions. The private tools function checks the exact grant. Its POS helper follows the transaction in 20261118042105, with scoped product locks, active-item and per-line price checks. It never runs as an owner identity. Keep this private variant aligned when updating owner POS. Count corrections require the expected stock and use the existing ledger trigger. Validate all new order transitions against merchantNextStatuses and the current database rules when those change.

Successful operational writes and their staff_access.events entries commit together. Each event carries account, membership, shop, operation, target, time, request ID, payload digest and minimal result. No separate browser read grant. The same request can replay once committed. A changed payload using the same key is rejected. The client saves pending sales by account and membership before submission and reuses the original request after refresh. Other pending writes keep their retry key only while the panel stays open. Check the current record before repeating a write after leaving the panel. Never clear uncertain sales to bypass recovery.

## Local tests

From the repository root use Node 24 on Windows, PostgreSQL 17 tools on PATH, and STAFF_TEST_TOOLS pointing to isolated auth.exe (Supabase Auth 2.200 with Windows socket compatibility), postgrest.exe (16.8), cert.pem and key.pem for loopback TLS. Set NODE_EXTRA_CA_CERTS to the test certificate. Run node scripts/test-staff-access.mjs with ports 57781–57784 free. The script creates a disposable database and loads relevant migration subsets, including messages, POS, ledger and stock guards. It auto-confirms fixture accounts locally and clears confirmation explicitly for the negative test. No email delivery. It exercises seven permission boundaries, real local password sessions, separate shops, concurrency, replay, attribution and rollback. Hosted settings, production data, Realtime and installed Android are outside this test.

## Pending rollout and rollback

1. Keep this branch separate from the non-Staff release. Review the exact permissions above. Verify backups and reproduce the target schema in staging. Check Auth confirmation, current shop fields, role grants, order status/history, product validators, POS tables, stock ledger/cost snapshot triggers and message validation against the current migrations. Check the function owner's access and ensure staff_access is private, outside exposed schemas.
2. The previous Staff drafts are uninstalled references. The updated supabase/pending/staff-access.sql is a single fresh installation, not an upgrade over a previously installed draft. If either the schema or RPC exists, stop and prepare an additive upgrade after inspecting existing memberships. Do not drop existing data.
3. Only after approval, rehearse the transaction and schema reload before releasing the client. Ensure anon and browser roles cannot read the private tables or call the helpers, only authenticated sessions can call the public entry point, and authenticated non-members remain denied. Recheck both shops, individual grants, legacy authentication, stock reconciliation and the real device UI.
4. On rollback stop new Staff activity, reconcile outstanding writes, and separately authorize supabase/pending/staff-access.rollback.sql. It revokes and drops the entry point and both helpers while keeping private memberships and the audit log. Restore the non-Staff client and verify normal sign-in and owner access. Do not undo committed sales, messages, stock or orders. To reinstate access, review retained grants and restore just the functions, revokes, grants and schema reload in one transaction after approval.
