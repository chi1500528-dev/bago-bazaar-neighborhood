import { afterEach, expect, it, vi } from "vitest";
import { startupRead } from "@/lib/startup";

const readClient = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({
  supabase: new Proxy({}, { get: readClient }),
}));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("importing the workspace helpers cannot start Auth before router setup", async () => {
  await Promise.all([import("@/lib/pos"), import("@/lib/stock"), import("@/lib/reports")]);
  expect(readClient).not.toHaveBeenCalled();
});

it("relays refresh, REST, signed images and chat RPC while leaving the media API alone", async () => {
  vi.useFakeTimers();
  const base = "https://fixture.supabase.co";
  vi.stubEnv("VITE_SUPABASE_URL", base);
  const { installSupabaseRelay, toRelayUrl, storageImageUrl } = await import("@/lib/sb-relay");
  const relay = location.origin + "/api/public/sb";
  const storagePath = "/storage/v1/object/sign/media/test%20image.webp?example=1";
  expect(storageImageUrl(base + storagePath)).toBe("/api/public/sb" + storagePath);
  expect(storageImageUrl(relay + storagePath)).toBe(relay + storagePath);
  expect(storageImageUrl("https://other.example" + storagePath)).toBe(
    "https://other.example" + storagePath,
  );
  const fetcher = vi.fn(async (_url: string, _init?: RequestInit) => new Response("{}"));
  vi.stubGlobal("fetch", fetcher);
  installSupabaseRelay();
  installSupabaseRelay();
  const refresh = "/auth/v1/token?grant_type=refresh_token";
  await window.fetch(base + refresh, { method: "POST" });
  await window.fetch(new URL(base + "/rest/v1/user_roles"));
  await window.fetch(base + "/rest/v1/rpc/chat_action_v1", { method: "POST" });
  await window.fetch("/api/chat-media");
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
    relay + refresh,
    relay + "/rest/v1/user_roles",
    relay + "/rest/v1/rpc/chat_action_v1",
    "/api/chat-media",
  ]);
  expect(toRelayUrl(base + "/storage/v1/object/sign/media/test")).toBe(
    relay + "/storage/v1/object/sign/media/test",
  );
  expect(toRelayUrl(base + ".example.test/rest/v1/")).toBe(base + ".example.test/rest/v1/");
  fetcher.mockImplementationOnce(
    (_url, init) =>
      new Promise<Response>((_, reject) =>
        init?.signal?.addEventListener("abort", () => reject(new Error("timeout"))),
      ),
  );
  const rejection = expect(window.fetch(base + refresh, { method: "POST" })).rejects.toThrow(
    "timeout",
  );
  await vi.advanceTimersByTimeAsync(8000);
  await rejection;
  expect(fetcher).toHaveBeenCalledTimes(5); // No custom retry of a rotating token.
});

it("times out even when the session lock stalls before fetch and retries only once", async () => {
  vi.useFakeTimers();
  const pending = vi.fn((_signal: AbortSignal) => new Promise<never>(() => {}));
  const rejection = expect(startupRead(pending)).rejects.toThrow("unavailable");
  await vi.advanceTimersByTimeAsync(12400);
  await rejection;
  expect(pending).toHaveBeenCalledTimes(2);
  expect(pending.mock.calls.every(([signal]) => signal.aborted)).toBe(true);
});

it("recovers a transient access read and accepts an explicit empty list", async () => {
  vi.useFakeTimers();
  const read = vi
    .fn()
    .mockResolvedValueOnce({ error: {}, data: null, status: 503 })
    .mockResolvedValueOnce({ error: null, data: [], status: 200 });
  const result = startupRead(read);
  await vi.advanceTimersByTimeAsync(400);
  await expect(result).resolves.toEqual([]);
  expect(read).toHaveBeenCalledTimes(2);
});

it.each([200, 401, 403, 429])(
  "never treats null/denial %s as an empty workspace or retries it",
  async (status) => {
    const read = vi.fn(async () => ({ error: status === 200 ? null : {}, data: null, status }));
    await expect(startupRead(read)).rejects.toThrow();
    expect(read).toHaveBeenCalledTimes(1);
  },
);

it("cancels a superseded account's request without retry", async () => {
  const parent = new AbortController();
  const pending = vi.fn((_signal: AbortSignal) => new Promise<never>(() => {}));
  const result = startupRead(pending, parent.signal);
  parent.abort();
  await expect(result).rejects.toThrow();
  expect(pending).toHaveBeenCalledTimes(1);
  expect(pending.mock.calls[0]![0].aborted).toBe(true);
});
