# Combined local candidate

GitHub main cc7598a is an ancestor of merchant checkpoint 0eb33c5. The latter remains the independent non-Staff candidate. Staff 405c74d integrates the Staff changes from 4d46cda and the normal sign-in gate. Checkout e3d00b1 integrates the held merchandise-only changes separately. Neither draft is an automatic migration.

## Sign-in
Normal sign-in waits for current server assignments before rendering a destination. One assignment opens directly. With several, only a membership returned for this account may match the saved choice. Otherwise the picker opens. Explicit return destinations and switching to Marketplace remain available. Failed lookups offer retry. Staff deployment therefore requires the RPC even for ordinary sign-in. No Staff SMTP or additional login is needed.

## Release gates and order
1. Compare the exact hosted schema, permissions and current functions against the reviewed versions. Verify a restorable backup, save existing function definitions and grants, and rehearse against a disposable copy. Never run all pending SQL as a batch.
2. Follow docs/staff-management.md for the single fresh installation of supabase/pending/staff-access.sql. Stop on existing Staff objects. Verify the private schema stays unexposed, direct access denied, authenticated RPC and all seven gates with two shops. Verify existing logins before releasing the Staff client.
3. Independently inspect validated shop constraints, nullability, all live place_order overloads, fee assignments and stored total calculation. See docs/merchandise-release.md. Hold checkout until verified. Skip its SQL when already enforced. Only an approved, exact matching older function lacking enforcement needs the conditional patch. Stop on any drift. Verify reports use merchandise subtotal and receipts preserve historical totals.
4. After separate approvals release only cleared components, verify the exact main revision in preview, then separately approve the web rollout. Check normal and revoked sign-in, role switching, per-shop checkout and reports on isolated data. Smoke-test the existing Android shell against an approved environment. No native files changed.
5. For independent code rollback revert e3d00b1 for checkout or 405c74d for Staff on a recovery branch. Restore a compatible non-Staff client before removing the Staff RPC, accounting for open clients. Reconcile pending transactions first. Use only the separately approved matching rollback scripts. Preserve Staff records and all business history. Keep checkout paused if rollback would restore courier charges.

## Verification boundaries
Local PostgreSQL, Auth and PostgREST checked private permissions, operations, role sign-ins and rollback. Local scripted Chromium checked Staff routing and both languages. Reports previews use mock responses. The isolated Staff server lacks the public Home feed and promotion endpoints. Marketplace routing can be checked there but its content cannot. No hosted migration, live transaction, installed device or production rollout was tested.
