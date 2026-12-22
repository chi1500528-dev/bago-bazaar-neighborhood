# Platform guest checkout

Local review only. Guest orders are independent of Reports. The existing signed-in checkout and Staff access migration are prerequisites. No merchant setting or shop allowlist.

## One server switch

Set `GUEST_CHECKOUT_MODE` on the Bago Market server. Missing, unknown and `off` values disable both placement and lookup. Use `open` for placement plus lookup and `tracking` for lookup only. A signed-out page reads the public mode from GET /api/guest-order without caching. POST enforces the mode again. Existing pages may need a refresh to see changed controls. No VITE flag or shop UUID is required.

## Before launch

1. Verify a fresh restore point that includes Staff Workspace. Check the existing Staff functions, order policies and stock triggers. Check that orders.customer_id is currently NOT NULL and no previous guest objects are installed. Review the exact Staff function text against the guarded patch. Rehearse on disposable data with `node scripts/test-staff-access.mjs --guest` using the existing Staff test tools. That test installs merchandise-only, reporting, Staff access, Staff Reports and Staff Workspace before Guest. Do not rerun those prerequisites on an already upgraded database. The Guest migration patches staff_access.operate, public.staff_access_v1 and public.staff_workspace_v1 in one transaction. A version mismatch must abort the migration. Confirm authenticator can assume service_role and that the private guest schema remains outside the API.
2. With separate approval, apply `supabase/pending/guest-checkout.sql` once, leaving the switch off. Verify the three public guest functions are service-role-only, receipts and budgets are private, signed-in checkout still works and a guest row cannot be read by unrelated accounts or Admin through normal order queries. The restrictive policy hides entire guest orders from non-owner Admin lists. Staff with View orders see the Guest marker. Only active Manage orders staff receive guest contact details through their assigned shop queue and order detail. The existing Confirm action stays manual.
3. Deploy compatible app and server code with mode off. Verify server-only SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, same-origin request routing and no logging or recording of tracking codes or request bodies. Never expose the service key to the client. Check the existing shop contact number is public before showing Call shop.
4. After separate launch approval, switch the server to open. Apply the environment to all running server instances. Only active, approved shops offering the chosen method can receive orders. Customer pays courier separately. Two unfinished guest orders per normalized phone per shop. The existing shared rate budgets remain 30 placement attempts and 120 lookup attempts per minute across the platform. Monitor saturation before expanding traffic.

The ordinary order number is for merchant support. The private tracking code is a bearer credential. Save it before leaving an uncertain submission. Retry on the same page with the original payload. After refresh, check tracking before starting over. A fresh code is a new request. No customer contact fields are persisted in browser storage by this flow.

## Stop or roll back

Switch to tracking first and keep the lookup UI, API and database objects available. Reconcile uncertain submissions. For an approved SQL rollback use `supabase/pending/guest-checkout.rollback.sql` only on the installed version. It drops placement and retains lookup if receipts exist. With no receipts it removes the privacy policy and guest objects and restores NOT NULL only if there are no customerless orders. The additional Staff response fields remain. Do not reapply the fresh-install script on a retained installation. A later reactivation after a SQL rollback needs a reviewed forward migration. Prefer the tracking switch for a temporary pause.
