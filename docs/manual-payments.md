# Manual transfers · draft release notes

## Workflow

An owner uses My Shop → Shop → Payment methods to save a receiving account. All methods start disabled. Only enabled provider names and revisions are shown at checkout. Cash retains the previous request and stock behavior. Checkout binds one provider revision and merchandise total to the first line of the existing per-shop request. Both order functions validate this in the order transaction. A mismatch rolls back stock and order writes. Recovery uses the existing order key or guest tracking digest. No funds pass through Bago Market.

The checkout result opens the saved beneficiary, QR and instructions on order detail or private guest tracking. Transfer only after that step. Optional screenshot and reference are submitted there. A submission is pending even with a screenshot. Review the actual bank or wallet statement, beneficiary, amount, time and reference before marking paid. Check for previously applied bank transactions across orders. No automatic reconciliation, bank reference uniqueness guarantee or automatic refund. Reject or request another submission if needed. Refresh to see updates. Fulfilment is still merchant-controlled. A payment event is never a second sale or POS tender.

Owner grants payment review separately under Staff after View Online Orders is active. Disabling membership or removing order visibility clears the grant. Verification is unavailable to the ordering account. Cancellation freezes submission and opens refund review. Only the owner records an external refund or, where no paid event exists, no transfer received. Reconcile late transfers separately. Retain audit history. Legacy cash orders acquire no new rows.

## Proof and operational limits

Images are optional. Follow [the private evidence release gates](payment-evidence-review.md). The draft stores opaque references and integrity metadata only. The server retrieves private bytes on demand. The database snapshot retains the selected QR reference even after a settings change. Reference-only submission and cash remain independent of the evidence store. Five submissions per order, 30 seconds apart. Guest requests require the private tracking code and share its lookup limiter.

## Before release

1. Verify an encrypted backup and isolated restore. Verify the preceding product-choices migration and checkout, Staff, guest, order cancellation and report definitions in a current isolated restore. Inspect saved function diffs, grants, exposure of private schemas, current DB headroom, retention obligations, relay body limits and redaction of request and response logging. Confirm no public caching. Test real mobile file selection and QR legibility using synthetic data.
2. Only after approval apply supabase/pending/manual-payments.sql in one transaction following product-choices.sql. Confirm empty methods, unchanged cash checkout and private RPC grants. The public guest RPC requires service_role. The other order RPC requires authenticated. No client receives a service key.
3. Release compatible server and clients before any owner enables a method. Preserve Guest Checkout OPEN, R2 and the relay. Check unsigned tracking and authorized Staff revocation with isolated test orders. No payment-provider setup or native payment SDK required.

## Rollback

Disable new transfer methods first. Preserve cash, compatible tracking and order review until every outstanding transfer and refund is reconciled. Before adoption, roll back clients and use supabase/pending/manual-payments.rollback.sql after dependency review. It refuses saved methods, grants, payment history or function drift. After adoption retain the private schema, immutable snapshots and event history and forward-fix. Do not run the product choices rollback underneath this migration. Do not delete financial records to force a rollback.

## Tests

Run node scripts/test-product-choices.cjs on Windows with PostgreSQL binaries on PATH. It initializes a disposable loopback cluster using synthetic accounts and local migration files. Browser screenshots are isolated component fixtures. Hosted Supabase, physical Android, actual transfers and live credentials are outside this verification.
