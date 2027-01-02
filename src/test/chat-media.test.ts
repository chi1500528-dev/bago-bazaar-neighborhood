import { Blob as NodeBlob } from "node:buffer";
import { execFileSync } from "node:child_process";
import { it, expect, vi } from "vitest";
import { validInput, mediaRequest } from "@/lib/chat-media.server";
const auth = vi.hoisted(() => vi.fn());
const rpc = vi.hoisted(() => vi.fn());
const upload = vi.hoisted(() => vi.fn());
const remove = vi.hoisted(() => vi.fn());
const download = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    auth: { getUser: auth },
    rpc,
    storage: { from: () => ({ upload, remove, download }) },
  },
}));
const id = "11111111-1111-4111-8111-111111111111";
const req = (data = "data") =>
  new Request("http://localhost/api/chat-media", {
    method: "POST",
    body: data,
    headers: {
      authorization: "Bearer fake",
      "x-thread": id,
      "x-message": id,
      "content-type": "image/jpeg",
    },
  });
it("rejects spoofing, scripts, arbitrary data and mixed containers", () => {
  expect(validInput("audio/webm", Uint8Array.from([26, 69, 223, 163]))).toBe(true);
  expect(validInput("image/jpeg", new TextEncoder().encode("<svg/>"))).toBe(false);
  expect(validInput("image/svg+xml", new TextEncoder().encode("<svg/>"))).toBe(false);
  expect(validInput("video/mp4", new TextEncoder().encode("OggS"))).toBe(false);
});
it("never commits bytes for missing authentication, rejected membership or invalid media", async () => {
  expect((await mediaRequest(new Request("http://localhost/api/chat-media"))).status).toBe(401);
  auth.mockResolvedValue({ data: { user: { id } } });
  rpc
    .mockResolvedValueOnce({ data: null, error: { code: "P0001" } })
    .mockResolvedValue({ data: { available: true } });
  expect((await mediaRequest(req())).status).toBe(403);
  vi.stubEnv("CHAT_FFMPEG", "not-executed");
  try {
    expect((await mediaRequest(req())).status).toBe(400);
  } finally {
    vi.unstubAllEnvs();
  }
  expect(rpc.mock.calls.map((call) => call[1].op)).toEqual(["check", "check"]);
});

it("starts FFmpeg with a fixed environment even when the server has secrets", async () => {
  const childProcess = process.getBuiltinModule("node:child_process");
  const spawn = vi.spyOn(childProcess, "spawn").mockImplementation(() => {
    throw new Error("stop before executing the encoder");
  });
  vi.stubEnv("CHAT_FFMPEG", "/usr/bin/ffmpeg");
  vi.stubEnv("BAGO_TEST_SECRET", "synthetic");
  try {
    auth.mockResolvedValue({ data: { user: { id: crypto.randomUUID() } } });
    rpc.mockResolvedValue({ data: { available: true } });
    const response = await mediaRequest(
      new Request("http://localhost/api/chat-media", {
        method: "POST",
        headers: req().headers,
        body: new Uint8Array([0xff, 0xd8, 0xff]),
      }),
    );
    expect(response.status).toBe(503);
    expect(spawn.mock.calls.length).toBe(1);
    const options = spawn.mock.calls[0]![2];
    expect(Object.keys(options?.env ?? {})).toEqual(["LANG"]);
    expect(options?.env?.["LANG"]).toBe("C");
  } finally {
    spawn.mockRestore();
    vi.unstubAllEnvs();
  }
});

const ff = process.env["CHAT_FFMPEG"];
it.skipIf(!ff).each([
  ["image/jpeg", "color=green:s=128x128", "mjpeg", "image2pipe", "image/jpeg"],
  ["video/webm", "color=red:s=128x128", "libvpx", "webm", "video/mp4"],
  ["audio/webm", "anullsrc=r=24000:cl=mono", "libopus", "webm", "audio/mp4"],
])(
  "transcodes synthetic %s and returns only confirmed uploads",
  async (mime, input, codec, format, output) => {
    const bytes = execFileSync(ff!, [
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      input,
      "-t",
      "0.3",
      "-codec",
      codec,
      "-f",
      format,
      "pipe:1",
    ]);
    auth.mockResolvedValue({ data: { user: { id: crypto.randomUUID() } } });
    rpc.mockImplementation(async (_, p) => ({
      data: p.op === "reserve" ? { ticket: id } : p.op === "check" ? { available: true } : true,
    }));
    upload.mockResolvedValue({ error: null });
    const headers = req().headers;
    headers.set("content-type", mime);
    const caption = Buffer.from("စာတန်း");
    headers.set("x-caption-bytes", String(caption.length));
    const response = await mediaRequest(
      new Request("http://localhost/api/chat-media", {
        method: "POST",
        headers,
        body: new Uint8Array(Buffer.concat([caption, bytes])),
      }),
    );
    expect(response.status).toBe(201);
    expect(rpc.mock.calls.at(-1)![0]).toBe("chat_caption_v1");
    expect(rpc.mock.calls.at(-1)![1]).toMatchObject({ caption: "စာတန်း", use_r2: false });
    expect(rpc.mock.calls.at(-1)![1].op).toBe("commit");
    const payload = rpc.mock.calls.at(-2)![1];
    expect(payload.op).toBe("reserve");
    expect(payload.content).toBeUndefined();
    expect(upload.mock.calls.at(-1)![0]).toBe("v1/" + id);
    expect(upload.mock.calls.at(-1)![2].upsert).toBe(false);
    expect(payload.kind).toBe(output);
    execFileSync(ff!, ["-v", "error", "-xerror", "-i", "pipe:0", "-f", "null", "-"], {
      input: upload.mock.calls.at(-1)![1],
    });
  },
);
it.skipIf(!ff).each([
  ["quota", 507, 0, 0],
  ["failed upload", 503, 1, 0],
  ["failed commit", 503, 1, 1],
  ["cleanup denied", 503, 1, 1],
  ["lost ack", 201, 1, 0],
  ["unknown", 503, 1, 0],
  ["duplicate", 201, 0, 0],
] as const)("handles %s safely", async (mode, status, uploads, removals) => {
  const bytes = execFileSync(ff!, [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=blue:s=96x96",
    "-frames:v",
    "1",
    "-codec",
    "mjpeg",
    "-f",
    "image2pipe",
    "pipe:1",
  ]);
  auth.mockResolvedValue({ data: { user: { id: crypto.randomUUID() } } });
  upload.mockClear().mockResolvedValue({ error: mode === "failed upload" });
  remove.mockClear().mockResolvedValue({ error: mode === "cleanup denied" });
  rpc.mockClear().mockImplementation(async (_, p) => {
    if (p.op === "reserve")
      return {
        data:
          mode === "quota"
            ? { limited: true }
            : mode === "duplicate"
              ? { committed: true }
              : { ticket: id },
      };
    if (p.op === "commit") return { error: true };
    if (p.op === "abort")
      return {
        data:
          mode === "lost ack"
            ? "committed"
            : mode === "unknown"
              ? "unknown"
              : mode === "failed upload"
                ? "absent"
                : "cleanup",
      };
    return { data: p.op === "check" ? { available: true } : true };
  });
  const response = await mediaRequest(
    new Request("http://localhost/api/chat-media", {
      method: "POST",
      headers: req().headers,
      body: new Uint8Array(bytes),
    }),
  );
  expect(response.status).toBe(status);
  expect(upload).toHaveBeenCalledTimes(uploads);
  expect(remove).toHaveBeenCalledTimes(removals);
  expect(rpc.mock.calls.some(([, p]) => p.op === "released")).toBe(
    ["failed upload", "failed commit"].includes(mode),
  );
});
it("refuses delivery when stored content fails its recorded digest", async () => {
  auth.mockResolvedValue({ data: { user: { id } } });
  rpc.mockResolvedValue({
    data: { key: "v1/" + id, type: "image/jpeg", size: 3, sha: "0".repeat(64) },
  });
  download.mockResolvedValue({ data: new NodeBlob(["bad"]) });
  const r = await mediaRequest(
    new Request("http://localhost/api/chat-media", { headers: req().headers }),
  );
  expect(r.status).toBe(503);
  expect(await r.text()).toBe("");
});

it.each(["paused", "daily", "capacity"])(
  "does not consume a request body or invoke FFmpeg for %s",
  async (reason) => {
    const request = req(),
      read = vi.spyOn(request.body!, "getReader");
    auth.mockResolvedValue({ data: { user: { id } } });
    rpc.mockResolvedValue({ data: { reason } });
    const response = await mediaRequest(request);
    expect(read).not.toHaveBeenCalled();
    expect(response.status).toBe(507);
    expect(response.headers.get("x-media-error")).toBe(reason);
  },
);

it("reauthorizes every range even on a verified cache hit and denies revoked Staff", async () => {
  const { createHash } = await import("node:crypto");
  const bytes = Buffer.from("0123456789");
  const file = {
    key: "v1/" + id,
    type: "video/mp4",
    size: bytes.length,
    sha: createHash("sha256").update(bytes).digest("hex"),
  };
  auth.mockResolvedValue({ data: { user: { id } } });
  rpc.mockResolvedValue({ data: file });
  download.mockClear().mockResolvedValue({ data: new NodeBlob([bytes]) });
  const get = (range: string) => {
    const headers = req().headers;
    headers.set("range", range);
    return mediaRequest(new Request("http://localhost/api/chat-media", { headers }));
  };
  const first = await get("bytes=1-4");
  expect(first.status).toBe(206);
  expect(first.headers.get("content-range")).toBe("bytes 1-4/10");
  expect(first.headers.get("cache-control")).toBe("private, no-store");
  expect(await first.text()).toBe("1234");
  expect(await (await get("bytes=-3")).text()).toBe("789");
  expect((await get("bytes=10-")).status).toBe(416);
  expect((await get("bytes=1-2,4-7")).status).toBe(416);
  rpc.mockResolvedValue({ data: null, error: { code: "P0001" } });
  expect((await get("bytes=5-")).status).toBe(403);
  expect(download).toHaveBeenCalledOnce();
});
it.skipIf(!ff).each([
  ["audio/webm", "anullsrc=r=16000:cl=mono:d=62", "libopus"],
  ["video/webm", "color=s=64x64:d=21", "libvpx"],
])(
  "rejects overlong %s before storage",
  async (mime, input, codec) => {
    const bytes = execFileSync(ff!, [
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      input,
      "-c",
      codec,
      "-f",
      "webm",
      "pipe:1",
    ]);
    auth.mockResolvedValue({ data: { user: { id: crypto.randomUUID() } } });
    rpc.mockResolvedValue({ data: { available: true } });
    upload.mockClear();
    const headers = req().headers;
    headers.set("content-type", mime);
    const r = await mediaRequest(
      new Request(req().url, { headers, method: "POST", body: new Uint8Array(bytes) }),
    );
    expect(r.headers.get("x-media-error")).toBe("duration");
    expect(upload).not.toHaveBeenCalled();
  },
  24000,
);

// Exercise the production handler and encoder with synthetic identities and
// an in-memory Storage transport. The PostgreSQL tests cover the real grants.
it.skipIf(!ff)(
  "round-trips both directions and restores encrypted synthetic media including held bytes",
  async () => {
    const fs = await import("node:fs"),
      os = await import("node:os"),
      path = await import("node:path");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bm-clip-"));
    const image = execFileSync(ff!, [
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      "color=s=128x128",
      "-frames:v",
      "1",
      "-c:v",
      "mjpeg",
      "-f",
      "image2pipe",
      "pipe:1",
    ]);
    const voice = execFileSync(ff!, [
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      "sine=d=3",
      "-c:a",
      "libopus",
      "-f",
      "webm",
      "pipe:1",
    ]);
    let video: Buffer;
    try {
      const output = path.join(dir, "tail.mp4");
      execFileSync(ff!, [
        "-v",
        "error",
        "-f",
        "lavfi",
        "-i",
        "testsrc2=s=352x288:d=4",
        "-c:v",
        "libx264",
        "-b:v",
        "475k",
        output,
      ]);
      video = fs.readFileSync(output);
      expect(video.indexOf("moov")).toBeGreaterThan(video.indexOf("mdat"));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    const roster = ["customer", "owner", "staff"];
    const files = new Map<string, InstanceType<typeof NodeBlob>>(),
      backup = new Map<string, InstanceType<typeof NodeBlob>>();
    const ledger = new Map<
      string,
      { type: string; key: string; sha: string; size: number; actor: string }
    >();
    const pending = new Map<
      string,
      { type: string; key: string; sha: string; size: number; actor: string }
    >();
    const step = vi.spyOn(Date, "now");
    let tick = Date.now();
    auth.mockImplementation(async (actor) => ({ data: { user: { id: actor } } }));
    rpc.mockImplementation(async (_, { actor_id, op, m, kind, byte_count, sha }) => {
      if (!roster.includes(actor_id)) return { error: { code: "P0001" } };
      const existing = ledger.get(m);
      if (op === "read") return { data: existing };
      if (op === "check") return { data: existing ? { committed: true } : { available: true } };
      if (op === "reserve") {
        const ticket = crypto.randomUUID();
        pending.set(m, { key: "v1/" + ticket, type: kind, sha, size: byte_count, actor: actor_id });
        return { data: { ticket } };
      }
      if (op === "commit") {
        ledger.set(m, pending.get(m)!);
        return { data: true };
      }
      throw Error("unexpected operation");
    });
    const bucket = (map: typeof files) => ({
      upload: async (key: string, bytes: Uint8Array, opts: { contentType: string }) => {
        if (map.has(key)) throw Error("duplicate");
        map.set(key, new NodeBlob([new Uint8Array(bytes)], { type: opts.contentType }));
        return { error: null };
      },
      download: async (key: string) => ({ data: map.get(key) }),
    });
    upload.mockImplementation(bucket(files).upload);
    download.mockImplementation(bucket(files).download);
    try {
      for (const [mime, data] of [
        ["image/jpeg", image],
        ["audio/webm", voice],
        ["video/mp4", video],
      ] as const) {
        for (const [from, to] of [
          ["customer", "owner"],
          ["owner", "customer"],
          ["staff", "customer"],
          ["customer", "staff"],
        ] as const) {
          step.mockReturnValue((tick += 5000));
          const mid = crypto.randomUUID();
          const call = (actor: string, send = false, probe = false) =>
            mediaRequest(
              new Request(req().url, {
                method: send ? "POST" : "GET",
                ...(send ? { body: new Uint8Array(data) } : {}),
                headers: {
                  authorization: "Bearer " + actor,
                  "x-thread": id,
                  "x-message": mid,
                  "content-type": mime,
                  ...(probe ? { "x-media-check": "1" } : {}),
                },
              }),
            );
          expect((await call(from, true)).status).toBe(201);
          expect((await call(from, false, true)).headers.get("X-Media-Committed")).toBe("1");
          const r = await call(to);
          expect(r.status).toBe(200);
          const bytes = Buffer.from(await r.arrayBuffer());
          execFileSync(ff!, ["-v", "error", "-xerror", "-i", "pipe:0", "-f", "null", "-"], {
            input: bytes,
          });
          expect((await call("other-shop")).status).toBe(403);
        }
      }
      expect(files.size).toBe(12);
      const rows = [...ledger.values()]
        .filter((_, i) => i % 4 === 0)
        .map((v, i) => ({ key: v.key, bytes: v.size, mime: v.type, sha: v.sha, held: i === 1 }));
      const review = await import("../../scripts/review/storage.mjs" as string);
      await review.checkStorage(
        {
          from: (k: string) => bucket(k === "chat-private" ? files : backup),
          createBucket: async () => ({ error: null }),
        },
        [],
        (s: string) => (s.includes("json_agg") ? JSON.stringify(rows) : String(backup.size)),
      );
      expect(backup.size).toBe(3);
    } finally {
      step.mockRestore();
    }
  },
  60000,
);
