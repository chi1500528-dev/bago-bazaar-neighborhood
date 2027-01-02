import { execFileSync } from "node:child_process";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { createServer, request as httpRequest, type RequestOptions } from "node:http";
import { once } from "node:events";
import { expect, it, vi } from "vitest";
import { mediaRequest } from "@/lib/chat-media.server";
import { digest, parseInventory, type R2File } from "@/lib/chat-r2.server";

const rpc = vi.hoisted(() => vi.fn());
const download = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    auth: { getUser: async (id: string) => ({ data: { user: { id } } }) },
    rpc,
    storage: { from: () => ({ download }) },
  },
}));

const list = (xml: string, count = 0, truncated = false) =>
  '<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Name>bago-chat-private</Name><KeyCount>' +
  count +
  "</KeyCount><IsTruncated>" +
  truncated +
  "</IsTruncated>" +
  xml +
  "</ListBucketResult>";
it("requires an authoritative, complete inventory and rejects stale or foreign data", () => {
  const key = "12345678-1234-4234-8123-123456789012";
  const row =
    "<Contents><Key>v1/" +
    key +
    "</Key><Size>120</Size><StorageClass>STANDARD</StorageClass></Contents>";
  expect(parseInventory(list(row, 1)).entries).toEqual([key + ":120"]);
  expect(
    parseInventory(list("<NextContinuationToken>page</NextContinuationToken>", 0, true)).cursor,
  ).toEqual("page");
  for (const bad of [
    list("", 0, true),
    list(row, 2),
    list(row.replace("STANDARD", "STANDARD_IA"), 1),
    list(row.replace("120", ""), 1),
    list(row.replace("v1/", "other/"), 1),
    "<Error/>",
    list("").slice(0, -1),
  ])
    expect(() => parseInventory(bad)).toThrow();
});
const ff = process.env["CHAT_FFMPEG"];
it.skipIf(!ff)(
  "isolated signed transport, FFmpeg, retry, rollback, private ranges and encrypted byte recovery",
  async () => {
    const objects = new Map<string, Buffer>();
    const ledger = new Map<string, R2File>();
    const pending = new Map<string, R2File>();
    const thread = crypto.randomUUID();
    let reads = 0,
      puts = 0,
      upstream = 0,
      delay = 0;
    let corrupt = false,
      fail = false,
      deny = false,
      exhausted = false,
      ignoreRange = false;
    const server = createServer(async (req, res) => {
      const path = req.url!;
      if (
        path.startsWith("/bago-chat-private?list-type=2&max-keys=1000") &&
        req.headers.authorization?.includes("/auto/s3/aws4_request")
      ) {
        return res
          .writeHead(200)
          .end(
            path.includes("continuation-token=next")
              ? list("")
              : list("<NextContinuationToken>next</NextContinuationToken>", 0, true),
          );
      }
      if (
        !req.headers.authorization?.includes("/auto/s3/aws4_request") ||
        !/^\/bago-chat-private\/v1\/[a-f0-9-]{36}$/.test(path)
      )
        return res.writeHead(403).end();
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk);
      if (req.method === "PUT") {
        puts++;
        const bytes = Buffer.concat(chunks);
        if (
          req.headers["if-none-match"] !== "*" ||
          req.headers["x-amz-storage-class"] !== "STANDARD" ||
          digest(bytes) !== req.headers["x-amz-content-sha256"]
        )
          return res.writeHead(400).end();
        if (objects.has(path)) return res.writeHead(412).end();
        objects.set(path, bytes);
        return res.writeHead(fail ? 503 : 200).end();
      }
      reads++;
      const stored = objects.get(path);
      if (!stored) return res.writeHead(404).end();
      const range = !ignoreRange && req.headers.range?.match(/^bytes=(\d+)-(\d+)$/);
      const bytes = Buffer.from(
        range ? stored.subarray(Number(range[1]), Number(range[2]) + 1) : stored,
      );
      if (corrupt) bytes[0] = bytes[0]! ^ 1;
      if (delay) await new Promise((r) => setTimeout(r, delay));
      if (range)
        res.setHeader("Content-Range", "bytes " + range[1] + "-" + range[2] + "/" + stored.length);
      upstream += bytes.length;
      return res.writeHead(range ? 206 : 200, { "Content-Length": bytes.length }).end(bytes);
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const addr = server.address();
    if (!addr || typeof addr === "string") throw Error("test socket");
    // Redirect only this module's HTTPS transport to a loopback HTTP fixture.
    // Never contact any provider or read real credentials.
    const real = process.getBuiltinModule;
    const local = (url: URL, options: RequestOptions, cb: Parameters<typeof httpRequest>[2]) => {
      if (url.hostname !== "0".repeat(32) + ".r2.cloudflarestorage.com") throw Error("test target");
      return httpRequest("http://127.0.0.1:" + addr.port + url.pathname + url.search, options, cb);
    };
    vi.spyOn(process, "getBuiltinModule").mockImplementation(((name: string) =>
      name === "node:https" ? { request: local } : real(name)) as typeof process.getBuiltinModule);
    vi.stubEnv("CHAT_MEDIA_WRITES", "r2");
    vi.stubEnv("CHAT_R2_READS", "1");
    vi.stubEnv("CHAT_R2_ACCOUNT_ID", "0".repeat(32));
    vi.stubEnv("CHAT_R2_ACCESS_KEY_ID", "fixture");
    vi.stubEnv("CHAT_R2_SECRET_ACCESS_KEY", "synthetic");
    let tick = Date.now();
    const clock = vi.spyOn(Date, "now");
    let fresh = false,
      pages = 0;
    rpc.mockImplementation(
      async (name, { actor_id, op, m, parts, kind, sha, byte_count, token }) => {
        if (name !== "chat_r2_v1" || deny || !["customer", "owner", "staff"].includes(actor_id))
          return { error: { code: "P0001" } };
        if (exhausted && op !== "read") return { data: { reason: "capacity" } };
        if (op === "inventory") {
          pages++;
          return { data: { available: true, scan: thread } };
        }
        if (op === "listed" && token === thread && parts.length === 0 && pages === 2) {
          fresh = true;
          return { data: { fresh: true } };
        }
        if (op === "check" && !fresh) return { data: { reason: "inventory" } };
        if (op === "read") return { data: ledger.get(m) };
        if (op === "fetch" && ledger.get(m)?.key === "v1/" + token)
          return { data: { available: true } };
        if (op === "check")
          return { data: ledger.has(m) ? { committed: true } : { available: true } };
        if (op === "reserve") {
          if (ledger.has(m)) return { data: { committed: true } };
          const ticket = pending.get(m)?.key.slice(3) ?? crypto.randomUUID();
          pending.set(m, { key: "v1/" + ticket, blocks: parts, sha, size: byte_count, type: kind });
          return { data: { ticket } };
        }
        if (op === "commit") {
          ledger.set(m, { ...pending.get(m)!, provider: "r2" } as R2File);
          return { data: true };
        }
        throw Error("unexpected RPC");
      },
    );
    let mid = crypto.randomUUID();
    function run(actor: string, range?: string, body?: Buffer, mime = "image/jpeg") {
      clock.mockReturnValue((tick += 5000));
      return mediaRequest(
        new Request("http://localhost/api/chat-media", {
          method: body ? "POST" : "GET",
          ...(body ? { body: new Uint8Array(body) } : {}),
          headers: {
            authorization: "Bearer " + actor,
            "x-thread": thread,
            "x-message": mid,
            "content-type": mime,
            ...(range === "poster" ? { "x-media-preview": "1" } : range ? { range } : {}),
          },
        }),
      );
    }
    try {
      const make = (source: string, opts: string) =>
        execFileSync(
          ff!,
          ["-v", "error", "-f", "lavfi", "-i", source, ...opts.split(" "), "pipe:1"],
          { env: {} },
        );
      const jpg = make("testsrc2=s=640x480", "-frames:v 1 -c:v mjpeg -f image2pipe");
      const audio = make("sine=d=3", "-c:a libopus -f webm");
      const video = make(
        "testsrc2=s=640x360:d=10",
        "-c:v libx264 -movflags frag_keyframe+empty_moov -f mp4",
      );
      exhausted = true;
      expect((await run("customer", undefined, jpg)).status).toBe(507);
      exhausted = false;
      expect(puts).toBe(0);
      fail = true;
      expect((await run("customer", undefined, jpg)).status).toBe(503);
      expect(puts).toBe(1);
      expect(ledger.size).toBe(0);
      fail = false;
      for (const [from, to, mime, input] of [
        ["customer", "owner", "image/jpeg", jpg],
        ["owner", "customer", "audio/webm", audio],
        ["staff", "customer", "video/mp4", video],
      ] as const) {
        const sent = await run(from, undefined, input, mime);
        expect([sent.status, sent.headers.get("x-media-error")]).toEqual([201, null]);
        const result = await run(to);
        expect(result.headers.get("cache-control")).toContain("no-store");
        const file = Buffer.from(await result.arrayBuffer());
        expect(digest(file)).toBe(ledger.get(mid)?.sha);
        execFileSync(ff!, ["-v", "error", "-i", "pipe:0", "-f", "null", "-"], {
          input: file,
          env: {},
        });
        if (input !== audio) {
          const preview = await run(to, "poster");
          expect(preview.status).toBe(200);
          expect(preview.headers.get("content-type")).toBe("image/jpeg");
          expect(preview.headers.get("cache-control")).toContain("no-store");
          if (input === video)
            expect(Number(preview.headers.get("x-media-seconds"))).toBeGreaterThan(9);
          expect((await preview.arrayBuffer()).byteLength).toBeLessThanOrEqual(65536);
          const count = reads;
          expect((await run(from, "poster")).status).toBe(200);
          expect((await run("another-shop", "poster")).status).toBe(403);
          deny = true;
          expect((await run("staff", "poster")).status).toBe(403);
          deny = false;
          exhausted = true;
          expect((await run(to, "poster")).status).toBe(507);
          exhausted = false;
          expect(reads).toBe(count);
        }
        const last = puts;
        expect((await run(from, undefined, input, mime)).status).toBe(201);
        expect(puts).toBe(last);
        if (input !== video) mid = crypto.randomUUID();
      }
      expect(objects.size).toBe(3);
      expect(puts).toBe(4);
      expect(pages).toBe(2);
      const key = randomBytes(32);
      for (const [path, bytes] of objects) {
        const iv = randomBytes(12),
          cipher = createCipheriv("aes-256-gcm", key, iv);
        cipher.setAAD(Buffer.from(path));
        const sealed = Buffer.concat([cipher.update(bytes), cipher.final()]);
        const restore = createDecipheriv("aes-256-gcm", key, iv);
        restore.setAAD(Buffer.from(path));
        restore.setAuthTag(cipher.getAuthTag());
        const restored = Buffer.concat([restore.update(sealed), restore.final()]);
        expect(digest(restored)).toBe([...ledger.values()].find((f) => path.endsWith(f.key))!.sha);
        objects.set(path, restored);
      }
      vi.stubEnv("CHAT_MEDIA_WRITES", "paused");
      expect((await run("customer", undefined, jpg)).status).toBe(503);
      vi.stubEnv("CHAT_MEDIA_WRITES", "supabase");
      const prior = reads;
      expect((await run("another-shop")).status).toBe(403);
      deny = true;
      expect((await run("staff")).status).toBe(403);
      deny = false;
      exhausted = true;
      expect((await run("customer")).status).toBe(507);
      exhausted = false;
      expect((await run("customer", "bytes=9999999-")).status).toBe(416);
      expect(reads).toBe(prior);
      delay = 85;
      const full = objects.get("/bago-chat-private/" + ledger.get(mid)!.key)!;
      for (const [start, end, want] of [
        [0, 196607, 196608],
        [262160, 294927, 65536],
      ] as const) {
        upstream = 0;
        const began = performance.now();
        const result = await run("staff", "bytes=" + start + "-" + end);
        expect(result.status).toBe(206);
        const bytes = Buffer.from(await result.arrayBuffer());
        expect(bytes.equals(full.subarray(start, end + 1))).toBe(true);
        expect(upstream).toBe(want);
        console.log(
          "Loopback with 85ms wait: full, upstream, served, elapsed ms",
          full.length,
          upstream,
          bytes.length,
          Math.round(performance.now() - began),
        );
      }
      delay = 0;
      corrupt = true;
      expect((await run("owner", "bytes=0-255")).status).toBe(503);
      corrupt = false;
      ignoreRange = true;
      expect((await run("customer", "bytes=0-255")).status).toBe(503);
      mid = crypto.randomUUID();
      ledger.set(mid, {
        provider: "supabase",
        key: "v1/" + mid,
        size: jpg.length,
        sha: digest(jpg),
        type: "image/jpeg",
      } as unknown as R2File);
      download.mockResolvedValue({ data: { size: jpg.length, arrayBuffer: async () => jpg } });
      expect((await run("owner")).status).toBe(200);
      expect((await run("staff", "poster")).status).toBe(200);
      expect(download).toHaveBeenCalledOnce();
    } finally {
      vi.restoreAllMocks();
      vi.unstubAllEnvs();
      server.closeAllConnections();
      server.close();
    }
  },
  45000,
);
