import { authReturnPath } from "./auth-return";

/** A started Google sign-in is only honoured for a short time. */
export const GOOGLE_PENDING_TTL_MS = 10 * 60_000;

export interface GooglePending {
  state: string;
  /** Raw nonce; Google only ever sees its SHA-256 hash. */
  nonce: string;
  returnTo?: string;
  at: number;
}

export type GoogleCallback =
  | { kind: "none" }
  | { kind: "token"; idToken: string; nonce: string; returnTo?: string }
  | { kind: "cancelled"; returnTo?: string }
  | { kind: "error" };

/** Google's sign-in page address. The ID token comes straight back to our own site. */
export function googleAuthUrl(input: {
  clientId: string;
  redirectUri: string;
  state: string;
  hashedNonce: string;
}): string {
  const query = new URLSearchParams({
    client_id: input.clientId,
    redirect_uri: input.redirectUri,
    response_type: "id_token",
    scope: "openid email profile",
    nonce: input.hashedNonce,
    state: input.state,
    prompt: "select_account",
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${query.toString()}`;
}

function parsePending(raw: string | null): GooglePending | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    const state = value["state"];
    const nonce = value["nonce"];
    const at = value["at"];
    if (typeof state !== "string" || state.length < 32) return null;
    if (typeof nonce !== "string" || nonce.length < 32) return null;
    if (typeof at !== "number") return null;
    const returnTo = authReturnPath(value["returnTo"]);
    return returnTo ? { state, nonce, at, returnTo } : { state, nonce, at };
  } catch {
    return null;
  }
}

/**
 * Reads Google's answer from the address fragment. It is accepted only when its
 * state matches the sign-in this browser tab started a moment ago.
 */
export function readGoogleCallback(
  hash: string,
  pendingRaw: string | null,
  now: number,
): GoogleCallback {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const state = params.get("state");
  const idToken = params.get("id_token");
  const error = params.get("error");
  if (!state || (!idToken && !error)) return { kind: "none" };
  const pending = parsePending(pendingRaw);
  if (
    !pending ||
    pending.state !== state ||
    now < pending.at ||
    now - pending.at > GOOGLE_PENDING_TTL_MS
  ) {
    return { kind: "error" };
  }
  if (error) {
    if (error !== "access_denied") return { kind: "error" };
    return pending.returnTo
      ? { kind: "cancelled", returnTo: pending.returnTo }
      : { kind: "cancelled" };
  }
  if (!idToken) return { kind: "error" };
  return pending.returnTo
    ? { kind: "token", idToken, nonce: pending.nonce, returnTo: pending.returnTo }
    : { kind: "token", idToken, nonce: pending.nonce };
}
