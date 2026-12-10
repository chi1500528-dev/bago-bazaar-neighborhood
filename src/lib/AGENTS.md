# src/lib rules

- Google sign-in goes browser → Google → our own `/auth` with an ID token, then `signInWithIdToken` (hashed nonce, single-use state; rules in `src/lib/domain/google-auth.ts`) — Supabase's redirect flow needs a page load on `*.supabase.co`, which the fetch relay cannot cover. Never start it inside the Capacitor WebView.
