import { afterEach, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { cleanupOne, evidenceRequest } from "@/lib/payment-evidence.server";
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc, auth: { getUser: async () => ({ data: { user: { id: "buyer" } } }) } },
}));
const id = "be18f9cf-f306-4200-9022-eb9c754ac1d6";
const call = (body: object) =>
  evidenceRequest(
    new Request("http://localhost/api/guest-order", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer synthetic" },
      body: JSON.stringify(body),
    }),
  );
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  rpc.mockReset();
});
function fixture() {
  vi.stubEnv("PAY_R2_ACCOUNT_ID", "a".repeat(32));
  vi.stubEnv("PAY_R2_ACCESS_KEY_ID", "fixture");
  vi.stubEnv("PAY_R2_SECRET_ACCESS_KEY", "fixture");
  vi.stubEnv("PAY_EVIDENCE_MODE", "open");
}
it("never accesses storage when disabled, malformed or denied", async () => {
  const store = vi.fn();
  vi.stubGlobal("fetch", store);
  vi.stubEnv("PAY_EVIDENCE_MODE", "off");
  expect((await call({ id })).status).toBe(403);
  fixture();
  expect((await call({ jpeg: "/9j/" })).status).toBe(403);
  expect(rpc).not.toHaveBeenCalled();
  rpc.mockResolvedValue({ error: true });
  expect((await call({ id })).status).toBe(403);
  expect(store).not.toHaveBeenCalled();
});
it.runIf(!!process.env["CHAT_FFMPEG"])(
  "meters failed writes, reuses verified uploads, checks private GET integrity and confirms orphan DELETE",
  async () => {
    fixture();
    const jpeg = execFileSync(process.env["CHAT_FFMPEG"]!, [
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      "color=green:size=256x256",
      "-frames:v",
      "1",
      "-c:v",
      "mjpeg",
      "-f",
      "image2pipe",
      "pipe:1",
    ]).toString("base64");
    let file: Uint8Array = new Uint8Array(),
      failed = true,
      finished = false,
      meta: object = {};
    const store = vi.fn(async (url: string, init: RequestInit) => {
      expect(url).toBe(
        "https://" + "a".repeat(32) + ".r2.cloudflarestorage.com/bago-payment-evidence/v1/" + id,
      );
      expect(new Headers(init.headers).get("authorization")).toMatch(/^AWS4/);
      expect(init.redirect).toBe("error");
      if (failed) return new Response(null, { status: 503 });
      if (init.method === "PUT") file = new Uint8Array(init.body as Uint8Array);
      return new Response(init.method === "GET" ? new Uint8Array(file) : null);
    });
    vi.stubGlobal("fetch", store);
    rpc.mockImplementation(async (_fn, { op, a }) => {
      if (op === "finish") {
        finished = true;
        meta = a;
      }
      return { data: { id, ...meta, reuse: finished } };
    });
    expect((await call({ jpeg })).status).toBe(403);
    expect(finished).toBe(false);
    failed = false;
    for (let k = 0; k < 2; k++) expect(await (await call({ jpeg })).json()).toEqual({ id });
    expect(store).toHaveBeenCalledTimes(2);
    const result = await call({ id });
    expect(result.headers.get("cache-control")).toContain("no-store");
    expect(new Uint8Array(await result.arrayBuffer())).toEqual(file);
    file[1] = file[1]! ^ 1;
    expect((await call({ id })).status).toBe(403);
    failed = true;
    await expect(cleanupOne()).rejects.toThrow();
    expect(rpc.mock.calls.at(-1)?.[1].op).toBe("reap");
    failed = false;
    expect(await cleanupOne()).toBe(true);
    expect(rpc.mock.calls.at(-1)?.[1].op).toBe("deleted");
  },
);
