# src/lib rules

- Google sign-in goes browser → Google → our own `/auth` with an ID token, then `signInWithIdToken` (hashed nonce, single-use state; rules in `src/lib/domain/google-auth.ts`) — Supabase's redirect flow needs a page load on `*.supabase.co`, which the fetch relay cannot cover. Never start it inside the Capacitor WebView.
- App icons, favicons and splash are cut from the approved `public/bago-assets/brand/bago-market-app-icon-1024.png` and served from versioned URLs in `branding-assets.ts`; bump `?v=` there and in `public/manifest.webmanifest` when they change — browsers and installed apps cache icons hard.
- Inbox rules (pinned first, archived hidden, search, quick-reply limits) live in `domain/chat.ts`; pin/archive are per-person rows in `conversation_states`, never columns on `conversations` — one side's tidy-up must not change what the other side sees. "Unread" reuses the existing read markers.
