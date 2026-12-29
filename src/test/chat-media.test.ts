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
  rpc.mockResolvedValueOnce({ data: null, error: {} }).mockResolvedValue({ data: true });
  expect((await mediaRequest(req())).status).toBe(400);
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
    rpc.mockResolvedValue({ data: true });
    const response = await mediaRequest(
      new Request("http://localhost/api/chat-media", {
        method: "POST",
        headers: req().headers,
        body: new Uint8Array([0xff, 0xd8, 0xff]),
      }),
    );
    expect(response.status).toBe(400);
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
    rpc.mockImplementation(async (_, p) => ({ data: p.op === "reserve" ? { ticket: id } : true }));
    upload.mockResolvedValue({ error: null });
    const headers = req().headers;
    headers.set("content-type", mime);
    const response = await mediaRequest(
      new Request("http://localhost/api/chat-media", {
        method: "POST",
        headers,
        body: new Uint8Array(bytes),
      }),
    );
    expect(response.status).toBe(201);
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
    return { data: true };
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
