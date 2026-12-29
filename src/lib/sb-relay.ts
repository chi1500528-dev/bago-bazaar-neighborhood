// Browser-only: send Supabase calls through our own site (/api/public/sb)
// so the app works where *.supabase.co is blocked. Call once on the client.
const SB = String(
  import.meta.env["VITE_SUPABASE_URL"] || "https://rvgqgtjkqmvjauqofsgt.supabase.co",
).replace(/\/+$/, "");

export function toRelayUrl(url: string): string {
  if (typeof window === "undefined" || !SB || !url.startsWith(SB + "/")) return url;
  return `${window.location.origin}/api/public/sb${url.slice(SB.length)}`;
}

// An <img> request does not use window.fetch. Handle old absolute Storage
// paths and cache hits as well, producing the same URL on SSR and hydration.
export function storageImageUrl(url: string) {
  if (!url.startsWith(SB + "/storage/v1/")) return url;
  const target = new URL(url);
  if (!target.pathname.startsWith("/storage/v1/")) return url;
  return "/api/public/sb" + target.pathname + target.search + target.hash;
}

let installed = false;
export function installSupabaseRelay() {
  if (installed || typeof window === "undefined" || !SB) return;
  installed = true;
  const orig = window.fetch.bind(window);
  window.fetch = (input, init) => {
    // The SDK owns refresh retries and token rotation. Bound each attempt, including
    // reading the body. Never replay a refresh or apply this to writes/uploads.
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (
      url.startsWith(SB + "/auth/v1/token?") &&
      new URL(url).searchParams.get("grant_type") === "refresh_token" &&
      !init?.signal &&
      !(input instanceof Request)
    ) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      return orig(toRelayUrl(url), { ...init, signal: controller.signal })
        .then(async (response) => {
          // A stalled body must reject as a network failure, not an invalid token.
          const bytes = await response.arrayBuffer();
          return new Response(bytes, response);
        })
        .finally(() => clearTimeout(timer));
    }
    if (typeof input === "string") return orig(toRelayUrl(input), init);
    if (input instanceof URL) return orig(toRelayUrl(input.href), init);
    if (input instanceof Request && input.url.startsWith(SB + "/")) {
      return orig(new Request(toRelayUrl(input.url), input), init);
    }
    return orig(input, init);
  };
}
