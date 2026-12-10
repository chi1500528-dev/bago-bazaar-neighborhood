// Browser-only Google sign-in. The browser goes to Google and comes straight back to
// our own /auth page with an ID token, which the existing Supabase client exchanges
// through the same-origin relay. No page ever has to open *.supabase.co, which is
// blocked on many Myanmar networks.
import {
  googleAuthUrl,
  readGoogleCallback,
  type GoogleCallback,
  type GooglePending,
} from "@/lib/domain/google-auth";

// A Google client ID is public (it is visible in every sign-in address); it is not a secret.
const CLIENT_ID = String(
  import.meta.env["VITE_GOOGLE_CLIENT_ID"] ||
    "1030365496188-4r6kkqk4mg9o3ak6lq2f5keqcfl6atfp.apps.googleusercontent.com",
);
const KEY = "bm.google-oauth";

/** True inside the Android/iOS shell, where Google refuses to sign in (embedded WebView). */
export function inNativeApp(): boolean {
  const shell = (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return shell?.isNativePlatform?.() === true;
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function randomHex(): string {
  return hex(crypto.getRandomValues(new Uint8Array(32)));
}

async function sha256Hex(text: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));
}

/** Leaves the page for Google. `returnTo` must already be a sanitized in-app path. */
export async function startGoogleSignIn(returnTo: string | undefined): Promise<void> {
  const state = randomHex();
  const nonce = randomHex();
  const hashedNonce = await sha256Hex(nonce);
  const pending: GooglePending = returnTo
    ? { state, nonce, returnTo, at: Date.now() }
    : { state, nonce, at: Date.now() };
  sessionStorage.setItem(KEY, JSON.stringify(pending));
  window.location.assign(
    googleAuthUrl({
      clientId: CLIENT_ID,
      redirectUri: `${window.location.origin}/auth`,
      state,
      hashedNonce,
    }),
  );
}

/** Reads Google's answer once; the saved state and nonce are single-use. */
export function takeGoogleCallback(): GoogleCallback {
  let saved: string | null = null;
  try {
    saved = sessionStorage.getItem(KEY);
  } catch {
    saved = null;
  }
  const result = readGoogleCallback(window.location.hash, saved, Date.now());
  if (result.kind !== "none") {
    try {
      sessionStorage.removeItem(KEY);
    } catch {
      // Nothing to clear when storage is unavailable.
    }
  }
  return result;
}
