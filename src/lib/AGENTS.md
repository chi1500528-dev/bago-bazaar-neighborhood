# src/lib rules

- Google sign-in goes browser → Google → our own `/auth` with an ID token, then `signInWithIdToken` (hashed nonce, single-use state; rules in `src/lib/domain/google-auth.ts`) — Supabase's redirect flow needs a page load on `*.supabase.co`, which the fetch relay cannot cover. Never start it inside the Capacitor WebView.
- App icons, favicons and splash are cut from the approved `public/bago-assets/brand/bago-market-app-icon-1024.png` and served from versioned URLs in `branding-assets.ts`; bump `?v=` there and in `public/manifest.webmanifest` when they change — browsers and installed apps cache icons hard.
- Inbox rules (pinned first, archived hidden, search, quick-reply limits) live in `domain/chat.ts`; pin/archive are per-person rows in `conversation_states`, never columns on `conversations` — one side's tidy-up must not change what the other side sees. "Unread" reuses the existing read markers.
- Barcode rules (Code 128 encoding, the 10-digit shop-internal code, label copy limits, the one-read camera gate) live in `domain/barcode.ts`; `barcode-decode.ts` loads the bundled reader only when a scan starts — no CDN, and camera frames never leave the device. Barcodes are always text; never parse them as numbers.


- Catalog keyword and selling-price bounds share one PostgREST logical expression before pagination; repeated `.or()` calls overwrite each other, while price sorting remains unchanged pending SQL approval.
- Terms/Privacy draft section copy lives in the bilingual dictionary; guest UI is fixture-only until approved server/database wiring, so preview must never imply a real order.
- Deletion and guest SQL in `supabase/pending` are review drafts only; reconcile order identity/anonymization constraints before separate rollout approval.
- Order-list tabs (shop New / In progress / History, customer Active / History) come from the status groups in `domain/rules.ts`; every status sits in exactly one tab per audience, and cards always show the real status. Customer tab, History filter and page live in the `/orders` URL (changed with `replace`) so Back from an order restores them; `components/site/order-list.tsx` holds the shared cards, tabs and pager for both lists.
