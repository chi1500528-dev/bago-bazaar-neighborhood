# Private chat storage release review

Review candidate only. Existing Supabase files stay in chat-private. Keep Guest Checkout open and keep the current FFmpeg configuration and application relay. No account upgrade, public domain, paid add-on or bulk copy is needed. No change to products, payment data or text chat.

## Operating decision

Keep the live 33,554,432-byte Supabase allocation and its existing safety review. Neither the deployed chat_transfer_v1 preflight nor bm_chat.admit may treat a stale organization estimate as current. Their seven-day limit applies to new attachments. R2 does not spend Supabase object bytes. Its preflight and reservation therefore use their own bucket inventory plus current database counters. R2 still honors the global emergency pause (zero budget or missing control), verified permissions and the database size limit. Completed files do not expire. The R2 default multipart abort rule cleans only unfinished multipart uploads. The app uses single PUTs.

## Automatic R2 reconciliation

The first eligible R2 upload checks the entire private bucket via signed ListObjectsV2. Recheck on demand after 24 hours. Existing playback does not depend on a fresh scan. Every page is charged as Class A in a committed RPC before the network request. A 60-second lease prevents competing scans. The server validates the bucket, Standard class, key format, byte count and pagination before the private ledger compares all object keys and lengths. Unknown files, missing committed objects, mismatches, incomplete scans or missing accounting block new uploads. A pending reservation may have no object yet and still consumes quota. Only a validated complete match advances inventory_at. Never update it manually. Retry after the lease if the network drops. For a discrepancy, pause writes, reconcile individually and preserve evidence.

The separate atomic check still runs before every reservation and charged playback. Only the app may write to the bucket. A bucket-scoped token cannot measure operations performed elsewhere in the account, other organizations or actual VPS bills. Check account totals daily and keep the large unused margin. If the account starts serving other high-volume apps, pause and reassess before they can consume that margin. No automated timestamp renewal, lifecycle expiry or automatic budget increase.

## Supabase fallback

Before each Supabase renewal the operator must collect usage for every Supabase organization project, including stored objects, outstanding uploads, unknown or orphan sizes, database size, cached and uncached egress and recent trends. Also reconcile Cloudflare account totals, pending operations and Google Cloud network spend, recovery headroom, retention and moderation coverage. Compare against provider bills with an allowance for delayed data. Check daily and before the seventh day. Stop admissions if evidence is missing or safety margins shrink. Verify the private bucket, project, restriction policies, per-file limits and a recoverable backup.

Only with separate authorization and a passing review, lock the singleton in bm_chat.capacity and update other_project_bytes to the verified conservative upper bound for all other projects and reviewed_at to the review time in the same transaction. Keep budget at 33554432, never override an emergency pause. Require this entire allocation plus all other storage including untracked files and growth to stay below 700,000,000 bytes, database below 300,000,000 bytes and current egress headroom after core business use. Recheck the result by read-only inspection. No scheduled timestamp update. A future automatic renewal would need trustworthy, independently monitored organization totals with outage and staleness handling.

## Private setup after approval

1. Keep bago-chat-private in APAC, Standard, no public access, no custom domain, r2.dev, CORS or object-expiry rules. Use a dedicated prefix v1/ only. Confirm account-level billing period and current usage before launch.
2. In R2 Overview open Manage API Tokens, Create Account API token, Object Read & Write, Apply to specific buckets only and select only bago-chat-private. Avoid admin scope. Restrict the source IP if the VPS has a stable verified outbound IP. Store the displayed Access Key ID and one-time Secret Access Key in an approved password manager. The general API token is not the S3 secret. See [Cloudflare credential instructions](https://developers.cloudflare.com/r2/api/tokens/).
3. Use a private, masked provisioning session on the VPS. Create a separate root-owned 0700 directory and 0600 server-only environment file outside the repository, for example /etc/bago-market-chat/r2.env. Supply CHAT_R2_ACCOUNT_ID, CHAT_R2_ACCESS_KEY_ID and CHAT_R2_SECRET_ACCESS_KEY there through a non-echoing prompt. Never put values on command lines, in chat, VITE variables, builds, error dumps or Git. Keep HTTP debug tracing disabled. Keep the protected Guest env file, GUEST_CHECKOUT_MODE=open and CHAT_FFMPEG=/usr/bin/ffmpeg. Use the existing app unit's EnvironmentFile support with the new file added separately. Load changes only at the approved app rollout. FFmpeg only receives its existing minimal environment.
4. The default CHAT_MEDIA_WRITES mode is supabase. Explicit paused rejects new uploads. Only r2 selects R2. Set CHAT_R2_READS=1 before allowing R2 writes and keep it set thereafter. Credentials and the mixed reader must survive rollback. Missing keys or metering errors cannot trigger a fallback write. The private S3 endpoint and bucket are fixed in the server. Browser and WebView still use the authenticated same-origin /api/chat-media route with no public caching.

For the VPS runtime, add a systemd drop-in to the verified app unit, with no credentials in the unit. Keep the existing protected environment files in place.

```ini
[Service]
EnvironmentFile=/etc/bago-market-chat/r2.env
```

In the protected file configure only the three private variables listed above and the two storage switches below. Enter secrets privately when authorized. Do not print the environment in diagnostics. Keep R2 credentials out of client builds, shell history, terminal recordings and request debug logs. Rotate with a second restricted credential before revoking the old one. The operating-system user responsible for the app must be trusted with the runtime environment.

The server still uses the existing /api/chat-media route and the Android shell still loads https://bagomarket.shop. There is no native change in this release. No rebuild is required for the existing hosted app.

## Quota and monitoring

- [Cloudflare Standard pricing](https://developers.cloudflare.com/r2/pricing/) currently includes 10 GB-month, 1 million Class A and 10 million Class B requests per month per account. The R2 app ledger stops before exceeding 5,000,000,000 bytes including pending reservations, 100,000 A or 1,000,000 B. A rolling 32 UTC date window covers month boundaries. The existing 8,192 total file and 30 files / 12 MiB per sender per day caps still span both providers. No automatic increases.
- The authorization RPC charges before network I/O. Each retry reserves another PUT and verification GET, including uncertain and cancelled attempts. PUT uses If-None-Match * with an immutable random key. A precondition failure needs the same full SHA-256 verification. A failed attempt stays counted in the ledger. Do not remove a ticket on an ambiguous response. Investigate stranded reservations manually. The server prepays inventory LIST pages. It does no HEAD, SDK retries or redirects.
- For separately authorized backup or maintenance, precharge each LIST page, HEAD or GET via the privileged bm_chat.r2_meter function with action list, head or get, appropriate byte estimate, zero extra storage and probe=false. Commit a successful reservation before each operation. Repeat for each retry. Disable unattended tools and do not issue out-of-band PUTs. Dashboard, external account users, backup tools and other applications can bypass app limits. Reserve their usage separately and pause if a discrepancy threatens headroom. No billing alert is a hard provider cap.
- The private r2_control.relay_limit starts at zero. Set it only after confirming spare VPS headroom, to the lesser of that safe amount and 500,000,000 bytes. Account for retransmissions and other app traffic separately. The R2 estimate covers PUT bodies, returned media bytes and 8 KiB per operation for overhead. GETs use aligned 64 KiB hash blocks. Legacy playback, text, Supabase APIs, external tools and other VPS traffic are outside this counter. Check [Premium network pricing](https://cloud.google.com/vpc/network-pricing) and actual project billing. The cap may stop playback, even when storage is available. The application logs aggregate category names at 80% without identifiers. Check the following private aggregates daily and investigate warnings immediately.

```sql
select reads_enabled,writes_enabled,relay_limit,extra_bytes,inventory_at,scan_started from bm_chat.r2_control;
select sum(a) as class_a,sum(b) as class_b,sum(outbound) as relay_estimate
from bm_chat.r2_usage where day >= (now() at time zone 'UTC')::date-31;
select provider,count(*),sum(bytes) from bm_chat.media group by provider;
select provider,count(*),sum(bytes) from bm_chat.uploads group by provider;
```

## Release gates and rollback

For this combined release, after explicit migration approval apply [chat-receipts.sql](../supabase/pending/chat-receipts.sql) first, then [chat-r2.sql](../supabase/pending/chat-r2.sql) in separate transactions. Both depend on the existing chat-controls and chat-interactions schema. Recheck the live definitions and grants before applying anything. Leave the existing chat-private bucket, grants, messaging tables and 32 MiB allocation unchanged. Verify chat_receipts_v1 is authenticated only, seen is private, chat_r2_v1 is service only, bm_chat.r2_meter is not executable by browser roles, and both R2 flags and outbound allowance start disabled. Reconcile counts before and after each step. Pause on any drift. Verify normal Chat and Guest Checkout availability without customer transactions.

Only after review, verify the exact merged commit in Preview, then update the VPS with that commit using the existing app unit. Activate only after its mixed-reader health check. To enable the service after approval, set reads_enabled and writes_enabled to true on the single bm_chat.r2_control row and set relay_limit to the separately verified positive allowance (maximum 500000000). Preserve existing counters. Use the application environment below and restart only that service at the approved switch. Never expose a token to the client build. The first preflight must produce a verified inventory before any upload.

| Setting | Initial release | R2 switch | Pause | Fallback |
|---|---|---|---|---|
| CHAT_R2_READS | 1 | 1 | 1 | 1 |
| CHAT_MEDIA_WRITES | supabase | r2 | paused | supabase |
| GUEST_CHECKOUT_MODE | open | open | open | open |
| CHAT_FFMPEG | /usr/bin/ffmpeg | unchanged | unchanged | unchanged |

Keep the root-only credentials on all four paths. If Supabase admission has expired, a fallback requires fresh verification first. Reverting read receipts independently requires reverting the receipt client first and then [chat-receipts.rollback.sql](../supabase/pending/chat-receipts.rollback.sql). Preserve the mixed storage reader. The [R2 rollback](../supabase/pending/chat-r2.rollback.sql) stops new R2 writes and retains the ledger. Never restore a database over production as a routine feature rollback.

### Operator checklist

1. Reconcile upstream main and confirm the reviewed version of chat-controls and chat-interactions including Staff grants. Keep both migrations separately reversible. Before any migration, obtain a fresh encrypted DB backup and verify a restore on an isolated target, including chat-interactions, Staff, policies, current budgets and object references. Rehearse both steps there first. The R2 migration adds private counters and provider metadata, narrows legacy byte accounting to Supabase, and creates service-only chat_r2_v1. It leaves both R2 switches off. Keep bm_chat outside exposed schemas. Verify anon/authenticated cannot execute the RPC, service_role can, and a wrong shop, disabled Staff account or altered message identity cannot read or commit.
2. Use synthetic identities and an isolated database to test real private R2 signing before production activation. Use only approved, metered test writes and private recovery. Verify conditional PUT, GET with range, lack of anonymous access, encrypted restore and a digest match. Reconcile synthetic space and operations in the launch budget. Leave writes paused on any failure.
3. Deploy the reviewed server with the mixed reader and Supabase writes first. Check legacy media and text with Guest Checkout still open. Confirm available outbound allowance and reserve. After separate approval, enable reads_enabled and the verified relay_limit, then writes_enabled in the singleton. Set CHAT_MEDIA_WRITES=r2 only for the reviewed switchover. No simultaneous old app nodes. Confirm effective flags without printing secrets. Test on a physical Myanmar SIM with VPN and Wi-Fi off using approved test accounts and media. Measure end-to-end startup, first playback, repeated seeks, weak network retry, backgrounding, microphone and cancellation on web and installed Android. Revoke Staff access and verify the next fetch is denied. No new native permission or plugin is used. A hosted WebView uses the deployed server. Bundled client updates still require their normal rebuild.
4. For an immediate R2 write pause use the reviewed chat-r2.rollback.sql after authorization. Keep reads enabled and credentials intact. Drain any previously authorized PUTs, reconcile pending keys and confirm legacy and R2 playback. To resume Supabase writes, check capacity and review freshness before setting CHAT_MEDIA_WRITES=supabase. For an all-provider upload pause use paused or the existing zero budget emergency gate. For a cost incident disable both R2 flags to stop further R2 requests, including playback. Text remains independent. Never roll back to a reader unaware of R2 once files exist, drop metadata or delete objects to reclaim space.

## Recovery and evidence

A database backup does not contain attachment bytes. Pause new writes, drain, and pair a consistent encrypted database backup with an encrypted object archive held outside Git. Include provider, ticket path, size, MIME, full and block hashes, pending attempts and evidence holds. Verify each metered download against the ledger, store the encryption key separately and test authenticated decryption and decoding in isolation. Restore into a private isolated target, compare every digest and verify that deleted or restricted messages remain inaccessible. Do not restore old quota counters into live service without reconciliation. Keep the operator and backup custodian separate from the authorized moderator and alternate. Review retention manually after 30 days. Preserve reported evidence at least 90 days after resolution, longer for open holds. No automatic deletion.

The automated tests exercise disposable PostgreSQL authorization and quota transactions and a loopback S3-shaped HTTP fixture with real FFmpeg bytes. Confirm live signature acceptance, real SIM routing, backup readiness and account headroom independently. No automated test uses a production credential.
