# Account deletion — review only

No real deletion has been performed, and no database change has been applied. The existing delete button still calls the existing server function; its explanation is corrected to describe today's limited behaviour. The larger deletion draft is not imported or called by the app.

## Confirmed current behaviour

- Account verifies the caller's access token server-side. It attempts to close owned shops, then deletes the Supabase Auth account; profile and roles cascade. The client signs out.
- The shop-close update result is not checked. It must be checked before the replacement flow promises shop closure.
- Saved addresses, wishlist, conversations/messages and order contacts do not cascade with the Auth account. They remain. Profiles and roles are the only public tables referencing Auth directly.
- Current chat supports plain text and a product reference, not uploaded chat attachments. Product photos are shared references, not ordinary chat uploads.
- Orders keep recipient name, phone, address, township and free-text note. Items keep product name/image/quantity/price; histories keep actor IDs. Online order details use the saved order. POS receipts use POS sale records and shop receipt settings; exports are PII-free but downloaded copies cannot be remotely erased.
- User roles are admin/merchant/customer. No staff membership table or cashier role exists; restricted cashier access is deferred. Accounts can also own shops.

## Replacement flow to review

1. Verify caller, inventory ownership and unresolved orders before changing anything. Fail closed for shop owners until ownership, open orders, receipt/shop contact details and business records are resolved. Admin/staff-like roles need a separate review, not the customer-only path.
2. Strip finished/cancelled order name, phone, address, township, note and account link, retaining order number/date/items/quantities/totals/status. Strip identifying action history IDs and inspect product/item free text and copied contacts before final approval.
3. Remove customer addresses, wishlist, chat state, customer conversations and both sides' ordinary messages in them. Inspect messages the user authored in other conversations too; current SQL draft is customer-conversation-only and does not yet cover merchant-authored messages.
4. Keep only necessary information for unresolved delivery/refund/dispute in restricted shop/admin access. Proposed limit: 30 days after resolution, for review, to allow short follow-up without retaining contacts indefinitely. A dispute is not represented by a dedicated table today; status completion alone cannot prove resolution. Do not activate the draft purge until explicit resolution and restricted-access rules are agreed.
5. Remove user-owned private media only when no preserved transaction/shop reference needs it. Paginate storage listing; never remove another user's files. Ordinary chat attachments are not implemented.
6. Revoke all app sessions, delete Auth/profile/roles, clear browser caches and session state. Do not touch the Google account. Verify failures and retries with synthetic data before promising completion.
7. Check saved copies: orders/items/history, POS/stock/import audit actor IDs, shop phone/address/receipt settings, chat names and last-message copies, private media, support copies and backups. Downloaded receipts/exports are outside app control. Agree backup retention separately.

## Staged SQL and remaining gaps

`supabase/pending/account-deletion.sql` is a partial review draft, not rollout-ready: it handles customer saved rows, customer conversations and order contacts, and blocks accounts owning shops. It does not yet implement explicit dispute resolution, a retention scheduler, media removal, all actor-ID anonymization or merchant/admin account handover. It must be reconciled with the guest-order constraint in `guest-checkout.sql` and verified in isolation.

No isolated local Supabase instance is available in this sandbox (Docker unavailable in the earlier check). No paid test project requested. Signed-in deletion and migration execution remain **Blocked**. Offline synthetic tests can exercise proposed eligibility and anonymization rules, but cannot prove database/storage/session deletion.

## Public and in-app request wording

The bilingual draft at `/privacy#delete-account` links to the owner-tested support email and gives Account → Delete my account instructions. It explicitly says what is not automatically removed today. Contact requests require identity verification before deletion; an email alone is not authority to delete a different account. No contact form or real email is sent.
