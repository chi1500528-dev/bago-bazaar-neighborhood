import { describe, expect, it } from "vitest";
import {
  GOOGLE_PENDING_TTL_MS,
  googleAuthUrl,
  readGoogleCallback,
} from "@/lib/domain/google-auth";

const state = "s".repeat(64);
const nonce = "n".repeat(64);
const at = 1_000_000;
const pending = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({ state, nonce, at, ...extra });

describe("Google sign-in return", () => {
  it("asks Google for an ID token bound to the hashed nonce, on our own page", () => {
    const url = new URL(
      googleAuthUrl({
        clientId: "client",
        redirectUri: "https://bagomarket.shop/auth",
        state,
        hashedNonce: "hashed",
      }),
    );
    expect(url.origin).toBe("https://accounts.google.com");
    expect(url.searchParams.get("response_type")).toBe("id_token");
    expect(url.searchParams.get("nonce")).toBe("hashed");
    expect(url.searchParams.get("state")).toBe(state);
    expect(url.searchParams.get("redirect_uri")).toBe("https://bagomarket.shop/auth");
  });

  it("accepts a token only with the state this tab started, and keeps the raw nonce", () => {
    expect(readGoogleCallback(`#state=${state}&id_token=tok`, pending(), at + 5_000)).toEqual({
      kind: "token",
      idToken: "tok",
      nonce,
    });
    expect(
      readGoogleCallback(`#state=${"x".repeat(64)}&id_token=tok`, pending(), at + 5_000),
    ).toEqual({ kind: "error" });
    expect(readGoogleCallback(`#state=${state}&id_token=tok`, null, at + 5_000)).toEqual({
      kind: "error",
    });
  });

  it("rejects an answer that arrives after the sign-in expired", () => {
    expect(
      readGoogleCallback(`#state=${state}&id_token=tok`, pending(), at + GOOGLE_PENDING_TTL_MS + 1),
    ).toEqual({ kind: "error" });
  });

  it("reports a cancelled sign-in separately from a failure", () => {
    expect(readGoogleCallback(`#state=${state}&error=access_denied`, pending(), at + 1)).toEqual({
      kind: "cancelled",
    });
    expect(readGoogleCallback(`#state=${state}&error=server_error`, pending(), at + 1)).toEqual({
      kind: "error",
    });
  });

  it("returns only to an allowed in-app page", () => {
    expect(
      readGoogleCallback(`#state=${state}&id_token=tok`, pending({ returnTo: "/checkout" }), at + 1),
    ).toEqual({ kind: "token", idToken: "tok", nonce, returnTo: "/checkout" });
    expect(
      readGoogleCallback(
        `#state=${state}&id_token=tok`,
        pending({ returnTo: "//evil.example" }),
        at + 1,
      ),
    ).toEqual({ kind: "token", idToken: "tok", nonce });
  });

  it("ignores other address fragments, such as email links", () => {
    expect(readGoogleCallback("#access_token=abc&type=recovery", pending(), at + 1)).toEqual({
      kind: "none",
    });
    expect(readGoogleCallback("", null, at)).toEqual({ kind: "none" });
  });
});
