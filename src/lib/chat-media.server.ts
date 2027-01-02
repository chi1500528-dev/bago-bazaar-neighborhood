import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  refreshInventory,
  blockHashes,
  putVerified,
  readVerified,
  r2Ready,
} from "./chat-r2.server";
import { z } from "zod";
const max = 8 * 1024 * 1024;
const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Resource-Policy": "same-origin",
};
class Failure extends Error {
  constructor(
    readonly status: number,
    readonly reason: string,
  ) {
    super(reason);
  }
}
const reject = (status: number, reason = "unavailable") =>
  new Response(null, { status, headers: { ...headers, "X-Media-Error": reason } });
async function within<T>(work: PromiseLike<T>, ms = 12000) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, fail) => {
        timer = setTimeout(() => fail(new Failure(504, "timeout")), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
const formats: Record<string, string> = {
  "image/jpeg": "jpeg_pipe",
  "image/png": "png_pipe",
  "image/webp": "webp_pipe",
  "video/mp4": "mov",
  "video/webm": "matroska",
  "audio/mp4": "mov",
  "audio/webm": "matroska",
  "audio/ogg": "ogg",
};
export function validInput(mime: string, b: Uint8Array) {
  const at = (s: string, i = 0) => s.split("").every((v, j) => b[i + j] === v.charCodeAt(0));
  switch (mime) {
    case "image/jpeg":
      return at("\xff\xd8\xff");
    case "image/png":
      return at("\x89PNG\r\n\x1a\n");
    case "image/webp":
      return at("RIFF") && at("WEBP", 8);
    case "audio/ogg":
      return at("OggS");
    case "audio/mp4":
    case "video/mp4":
      return at("ftyp", 4);
    case "audio/webm":
    case "video/webm":
      return at("\x1a\x45\xdf\xa3");
    default:
      return false;
  }
}
let busy = false;
const attempts = new Map<string, number>();
async function bounded(req: Request) {
  const reader = req.body?.getReader();
  if (!reader) throw new Failure(400, "format");
  const until = Date.now() + 210000;
  try {
    const data: Buffer[] = [];
    let n = 0;
    for (;;) {
      const r = await within(reader.read(), Math.min(30000, until - Date.now()));
      if (r.done) break;
      n += r.value.length;
      if (n > max) {
        throw new Failure(413, "size");
      }
      data.push(Buffer.from(r.value));
    }
    return Buffer.concat(data);
  } catch (e) {
    void reader.cancel().catch(() => {});
    throw e;
  }
}
// Only a server-configured executable, fixed demuxers and pipes. No URLs or user filenames.
async function normalize(bytes: Buffer, mime: string, signal: AbortSignal, poster = false) {
  const ff = process.env["CHAT_FFMPEG"];
  if (!ff || !process.getBuiltinModule) throw new Failure(503, "paused");
  if (!validInput(mime, bytes)) throw new Failure(400, "format");
  const { spawn } = process.getBuiltinModule("node:child_process");
  // A phone MP4 may put moov after mdat. FFmpeg’s temporary seek cache
  // is limited to the validated 8 MiB pipe; no URL or local file protocol.
  const seekable = mime.endsWith("/mp4");
  const photo = poster || mime.startsWith("image/"),
    voice = mime.startsWith("audio/");
  const kind = photo ? "image/jpeg" : voice ? "audio/mp4" : "video/mp4";
  const encode = photo
    ? [
        "-map",
        "0:v:0",
        "-frames:v",
        "1",
        "-vf",
        poster
          ? "scale='min(320,iw)':'min(320,ih)':force_original_aspect_ratio=decrease"
          : "scale='min(1440,iw)':'min(1440,ih)':force_original_aspect_ratio=decrease",
        "-c:v",
        "mjpeg",
        "-q:v",
        "4",
        "-f",
        "image2pipe",
      ]
    : [
        ...(voice
          ? ["-map", "0:a:0", "-vn", "-ac", "1", "-t", "60.5"]
          : [
              "-map",
              "0:v:0",
              "-map",
              "0:a:0?",
              "-t",
              "20.5",
              "-vf",
              "scale='min(640,iw)':'min(640,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,fps=24",
              "-c:v",
              "libx264",
              "-pix_fmt",
              "yuv420p",
              "-preset",
              "veryfast",
              "-b:v",
              "540k",
            ]),
        "-c:a",
        "aac",
        "-b:a",
        "48k",
        "-movflags",
        "frag_keyframe+empty_moov+default_base_moof",
        "-frag_duration",
        "1000000",
        "-f",
        "mp4",
      ];
  let seconds = 0;
  const out = await new Promise<Buffer>((resolve, reject) => {
    const child = spawn(
      ff,
      [
        "-v",
        poster ? "info" : "error",
        "-nostdin",
        "-progress",
        "pipe:2",
        "-xerror",
        "-max_alloc",
        "67108864",
        "-threads",
        "1",
        "-protocol_whitelist",
        ...(seekable ? ["cache,pipe", "-read_ahead_limit", "-1"] : ["pipe"]),
        "-f",
        formats[mime]!,
        "-i",
        seekable ? "cache:pipe:0" : "pipe:0",
        "-map_metadata",
        "-1",
        "-threads",
        "1",
        ...encode,
        "pipe:1",
      ],
      {
        // The encoder needs only its pipes and a fixed locale, never the app's credentials.
        env: { LANG: "C" },
        windowsHide: true,
        stdio: ["pipe", "pipe", "pipe"],
      },
    );
    const chunks: Buffer[] = [];
    let n = 0;
    let timeout = false,
      duration = 0,
      partial = "";
    const cancel = () => {
      child.kill("SIGKILL");
    };
    signal.addEventListener("abort", cancel, { once: true });
    const timer = setTimeout(
      () => {
        timeout = true;
        cancel();
      },
      poster ? 3000 : 20000,
    );
    child.stderr.on("data", (buf: Buffer) => {
      const rows = (partial + buf.toString()).split("\n");
      partial = rows.pop()!.slice(-160);
      if (poster) {
        const match = /Duration: 00:00:(\d+\.\d+)/.exec(rows.join("\n"));
        if (match) seconds = Number(match[1]);
      }
      for (const line of rows)
        if (line.startsWith("out_time_us="))
          duration = Math.max(duration, Number(line.slice(12)) || 0);
    });
    child.stdout.on("data", (b: Buffer) => {
      n += b.length;
      if (n > 2097152) child.kill("SIGKILL");
      else chunks.push(b);
    });
    child.on("error", () => reject(new Failure(503, "processing")));
    child.stdin.on("error", () => {});
    child.on("close", (code) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      if (signal.aborted) reject(new Failure(409, "cancelled"));
      else if (timeout) reject(new Failure(504, "processing"));
      else if (n > 2097152) reject(new Failure(413, "size"));
      // Allow a single codec frame of padding, never silently truncate a long recording.
      else if (!photo && duration > (voice ? 60 : 20) * 1000000 + 100000)
        reject(new Failure(422, "duration"));
      else if (code !== 0 || !n || (!photo && !duration)) reject(new Failure(422, "format"));
      else resolve(Buffer.concat(chunks));
    });
    child.stdin.end(bytes);
  });
  return { kind, content: out, seconds };
}

const hash = async (data: Buffer) =>
  Buffer.from(await crypto.subtle.digest("SHA-256", new Uint8Array(data))).toString("hex");

const bucket = () => supabaseAdmin.storage.from("chat-private");
type Call = (op: string, extra?: Record<string, unknown>) => Promise<unknown>;

// A timeout is ambiguous. Lock the attempt before compensating. Only the
// uncommitted random ticket can be cleaned, never a previously sent object.
// Failed compensation remains in the private ledger and consumes capacity.
async function compensate(call: Call, token: string) {
  const status = await call("abort", { token });
  if (status === "committed") return true;
  if (status === "absent") await call("released", { token });
  if (status === "cleanup") {
    const { error } = await within(bucket().remove(["v1/" + token]));
    if (!error) await call("released", { token });
  }
  return false;
}

async function storeMedia(
  call: Call,
  file: Awaited<ReturnType<typeof normalize>>,
  digest: string,
  signal: AbortSignal,
  r2: boolean,
) {
  const { kind, content } = file;
  const sha = await hash(content);
  const blocks = r2 ? blockHashes(content) : [];
  const result = (await call("reserve", {
    kind,
    digest,
    byte_count: content.length,
    sha,
    ...(r2 ? { parts: blocks } : {}),
  })) as { limited?: boolean; committed?: boolean; ticket?: string };
  if (result.limited) {
    const check = (await call("check", { byte_count: content.length })) as { reason?: string };
    return reject(507, check.reason ?? "capacity");
  }
  if (!result.committed) {
    const token = z.string().uuid().parse(result.ticket);
    if (r2) {
      try {
        await putVerified(
          { key: "v1/" + token, type: kind, size: content.length, sha, blocks },
          content,
          signal,
        );
        if (signal.aborted) throw Error();
        if ((await call("commit", { token })) !== true) throw Error();
        // Reuse the already verified bytes. A derivative failure must never
        // turn an accepted message into a failed send.
        if (kind !== "audio/mp4" && !rendering && !busy) {
          rendering = true;
          try {
            await makePoster("v1/" + token + ":" + sha, content, kind, signal);
          } catch {
            // A cold read can regenerate it.
          } finally {
            rendering = false;
          }
        }
      } catch (e) {
        // Never compensate a private R2 ticket through Supabase Storage.
        // Retain the reservation for safe retry or manual reconciliation.
        if (e instanceof Failure) throw e;
        return storageFailure(e, signal);
      }
      return new Response(null, { status: 201, headers });
    }
    try {
      if (signal.aborted) throw Error();
      const { error } = await within(
        bucket().upload("v1/" + token, new Uint8Array(content), {
          contentType: kind,
          cacheControl: "0",
          upsert: false,
          metadata: { attempt: token },
        }),
        25000,
      );
      if (error || signal.aborted) throw Error();
      if ((await call("commit", { token })) !== true) throw Error();
    } catch (e) {
      if (!(await compensate(call, token))) {
        if (e instanceof Failure) throw e;
        return reject(503, "storage");
      }
    }
  }
  return new Response(null, { status: 201, headers });
}

// Only verified, immutable bytes. Never cache an authorization decision.
// Share the initial Storage read with seeks for 45s. At most 4 x 2 MiB.
type FileInfo = {
  type: string;
  key: string;
  size: number;
  sha: string;
  provider?: "r2" | "supabase";
  blocks?: string[];
};
function storageFailure(e: unknown, signal: AbortSignal) {
  if (signal.aborted) return reject(409, "cancelled");
  if (e instanceof Error && e.message === "timeout") return reject(504, "timeout");
  return reject(503, "storage");
}
const reads = new Map<string, Promise<Uint8Array>>();
async function download(file: FileInfo) {
  const stored = await within(bucket().download(file.key), 20000);
  if (stored.error || stored.data.size !== file.size) throw new Failure(503, "storage");
  const bytes = Buffer.from(await stored.data.arrayBuffer());
  if ((await hash(bytes)) !== file.sha) throw new Failure(503, "storage");
  return new Uint8Array(bytes);
}
async function deliver(file: FileInfo, range: string | null, call: Call, signal: AbortSignal) {
  const total = file.size;
  if (!Number.isInteger(total) || total < 1 || total > 2097152) throw new Failure(503, "storage");
  let start = 0,
    end = total - 1;
  const h = new Headers({ ...headers, "Content-Type": file.type, "Accept-Ranges": "bytes" });
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (match?.[1]) {
      start = Number(match[1]);
      if (match[2]) end = Math.min(end, Number(match[2]));
    } else if (match?.[2]) start = Math.max(0, total - Number(match[2]));
    else start = total;
    if (start > end) {
      h.set("Content-Range", "bytes */" + total);
      return new Response(null, { status: 416, headers: h });
    }
    h.set("Content-Range", `bytes ${start}-${end}/${total}`);
  }
  if (file.provider === "r2") {
    if (!file.blocks || file.blocks.length !== Math.ceil(total / 65536) || !r2Ready())
      return reject(503, "storage");
    const token = z.string().uuid().parse(file.key.slice(3));
    await call("fetch", { token, byte_count: end - start + 1 });
    try {
      const part = await readVerified({ ...file, blocks: file.blocks }, start, end, signal);
      h.set("Content-Length", String(part.length));
      return new Response(part, { status: range ? 206 : 200, headers: h });
    } catch (e) {
      return storageFailure(e, signal);
    }
  }
  const key = file.key + ":" + file.sha;
  let job = reads.get(key);
  if (!job) {
    job = download(file);
    if (reads.size < 4) {
      reads.set(key, job);
      const expire = () => {
        if (reads.get(key) === job) reads.delete(key);
      };
      void job.then(() => setTimeout(expire, 45000), expire);
    }
  }
  const bytes = await job;
  h.set("Content-Length", String(end - start + 1));
  return new Response(bytes.slice(start, end + 1), { status: range ? 206 : 200, headers: h });
}
const lastWarning = new Map<string, number>();
function warnLimits(warnings: string[]) {
  for (const label of ["storage", "class-a", "class-b", "relay"]) {
    if (!warnings.includes(label) || Date.now() - (lastWarning.get(label) ?? 0) < 3600000) continue;
    lastWarning.set(label, Date.now());
    console.warn("Private chat media above 80%:", label);
  }
}
// Process-local, immutable derivatives only. Never cache membership or URLs.
// Even a hit requires a fresh "read" and a prepaid R2 relay allowance.
type Poster = { jpeg: Uint8Array; seconds: number; expires: number };
const posters = new Map<string, Poster>();
let rendering = false;
async function makePoster(key: string, bytes: Buffer, mime: string, signal: AbortSignal) {
  const { content, seconds } = await normalize(bytes, mime, signal, true);
  const jpeg = mime === "image/jpeg" && content.length >= bytes.length ? bytes : content;
  if (jpeg.length > bytes.length || jpeg.length > 65536) throw new Failure(422, "processing");
  const cached = { jpeg: new Uint8Array(jpeg), seconds, expires: Date.now() + 300000 };
  if (posters.size >= 64) posters.delete(posters.keys().next().value!);
  posters.set(key, cached);
  const expiry = cached.expires;
  setTimeout(() => {
    if (posters.get(key)?.expires === expiry) posters.delete(key);
  }, 300000).unref?.();
  return cached;
}
async function preview(file: FileInfo, call: Call, signal: AbortSignal) {
  if (!["image/jpeg", "video/mp4"].includes(file.type)) return reject(415, "format");
  const key = file.key + ":" + file.sha;
  let cached = posters.get(key);
  if (cached && cached.expires > Date.now()) {
    if (file.provider === "r2")
      await call("fetch", {
        token: z.string().uuid().parse(file.key.slice(3)),
        byte_count: cached.jpeg.length,
      });
  } else {
    if (rendering || busy) return reject(429, "busy");
    rendering = true;
    try {
      const original = await deliver(file, null, call, signal);
      if (!original.ok) return original;
      const bytes = Buffer.from(await original.arrayBuffer());
      signal.throwIfAborted();
      cached = await makePoster(key, bytes, file.type, signal);
    } finally {
      rendering = false;
    }
  }
  return new Response(new Uint8Array(cached.jpeg), {
    headers: {
      ...headers,
      "Content-Type": "image/jpeg",
      "X-Media-Seconds": String(cached.seconds),
    },
  });
}

export async function mediaRequest(req: Request) {
  const auth = req.headers.get("authorization");
  const id = z.string().uuid();
  const c = req.headers.get("x-thread"),
    m = req.headers.get("x-message"),
    target = req.headers.get("x-reply");
  if (
    !auth?.startsWith("Bearer ") ||
    !id.safeParse(c).success ||
    !id.safeParse(m).success ||
    (target !== null && !id.safeParse(target).success)
  )
    return reject(401, "session");
  try {
    const {
      data: { user },
      error,
    } = await within(supabaseAdmin.auth.getUser(auth.slice(7)));
    if (error || !user)
      return error && (!error.status || error.status >= 500)
        ? reject(503, "network")
        : reject(401, "session");
    const writes = process.env["CHAT_MEDIA_WRITES"] ?? "supabase";
    const mixed = process.env["CHAT_R2_READS"] === "1";
    const r2 = writes === "r2";
    let caption = "";
    async function call(
      op: string,
      extra: Record<string, unknown> = {},
      refreshed = false,
    ): Promise<unknown> {
      const route = op === "read" || op === "fetch" ? mixed : r2;
      const transfer = op === "check" || op === "commit";
      const r = (await within(
        supabaseAdmin.rpc(
          (op === "commit" && caption
            ? "chat_caption_v1"
            : route
              ? "chat_r2_v1"
              : transfer
                ? "chat_transfer_v1"
                : "chat_media_v1") as never,
          {
            actor_id: user!.id,
            c,
            m,
            op,
            ...(op === "commit" && caption ? { caption, use_r2: r2 } : {}),
            ...(transfer || (route && op === "reserve") ? { target } : {}),
            ...extra,
          } as never,
        ),
      )) as unknown as { data: unknown; error: { code?: string } | null };
      if (r.error) {
        if (["P0001", "P0002", "42501"].includes(r.error.code ?? ""))
          throw new Failure(403, "access");
        throw new Failure(503, "storage");
      }
      if (!r.data) throw new Failure(403, "access");
      if (route) {
        const result = r.data as {
          reason?: string;
          warnings?: string[];
          available?: boolean;
          provider?: string;
        };
        if (result.warnings?.length) warnLimits(result.warnings);
        if (result.reason === "inventory") {
          if (refreshed || (op !== "check" && op !== "reserve")) throw new Failure(503, "paused");
          try {
            await refreshInventory(call, req.signal);
          } catch (e) {
            if (e instanceof Failure) throw e;
            throw new Failure(503, "storage");
          }
          return call(op, extra, true);
        }
        if (result.reason)
          throw new Failure(
            result.reason === "busy" ? 429 : result.reason === "paused" ? 503 : 507,
            result.reason,
          );
        if (op === "fetch" && result.available !== true) throw new Failure(503, "storage");
        if (op === "read" && !["r2", "supabase"].includes(result.provider ?? ""))
          throw new Failure(503, "storage");
      }
      return r.data;
    }
    const probe = req.method === "GET" && req.headers.get("x-media-check") === "1";
    if (req.method === "GET" && !probe && req.headers.get("x-media-preview") === "1")
      return await preview((await call("read")) as FileInfo, call, req.signal);
    if (req.method === "GET" && !probe)
      return await deliver(
        (await call("read")) as FileInfo,
        req.headers.get("range"),
        call,
        req.signal,
      );
    if (r2 ? !mixed || !r2Ready() : writes !== "supabase") return reject(503, "paused");
    const mime = req.headers.get("content-type")?.split(";")[0] ?? "";
    if (!probe && !Object.hasOwn(formats, mime)) return reject(415, "format");
    if (Number(req.headers.get("content-length")) > max) return reject(413, "size");
    const estimate = Number(req.headers.get("x-media-estimate") ?? 1);
    if (!Number.isInteger(estimate) || estimate < 1 || estimate > 2097152)
      return reject(413, "size");
    const check = (await call("check", { byte_count: estimate })) as {
      committed?: boolean;
      reason?: string;
      available?: boolean;
    };
    if (check.committed && probe)
      return new Response(null, { status: 200, headers: { ...headers, "X-Media-Committed": "1" } });
    if (check.reason) return reject(check.reason === "busy" ? 429 : 507, check.reason);
    if (!process.env["CHAT_FFMPEG"] || !process.getBuiltinModule) return reject(503, "paused");
    if (!check.available && !check.committed) return reject(503, "paused");

    const now = Date.now();
    for (const [k, v] of attempts) if (v < now) attempts.delete(k);
    if (attempts.has(user.id) || busy) return reject(429, "busy");
    if (probe) return new Response(null, { status: 204, headers });
    attempts.set(user.id, now + 3500);
    const payload = await bounded(req);
    const prefix = Number(req.headers.get("x-caption-bytes") ?? 0);
    if (!Number.isInteger(prefix) || prefix < 0 || prefix > 7600 || prefix >= payload.length)
      return reject(400, "format");
    if (prefix) {
      try {
        caption = new TextDecoder("utf-8", { fatal: true })
          .decode(payload.subarray(0, prefix))
          .trim();
      } catch {
        return reject(400, "format");
      }
      if (!caption || caption.length > 1900 || caption.includes("\0")) return reject(400, "format");
    }
    const data = payload.subarray(prefix);
    if (req.signal.aborted) return reject(409, "cancelled");
    if (busy) return reject(429, "busy");
    busy = true;
    let file;
    try {
      file = await normalize(data, mime, req.signal);
    } finally {
      busy = false;
    }
    if (req.signal.aborted) return reject(409, "cancelled");
    return await storeMedia(call, file, await hash(payload), req.signal, r2);
  } catch (e) {
    if (e instanceof Failure) return reject(e.status, e.reason);
    return reject(503, "network");
  }
}

/** Share the single encoder slot, never the chat bucket or quota. */
export async function evidenceJpeg(input: Buffer, signal: AbortSignal) {
  if (busy || rendering || signal.aborted) throw Error("busy");
  busy = true;
  try {
    return (await normalize(input, "image/jpeg", signal)).content;
  } finally {
    busy = false;
  }
}
