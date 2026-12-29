import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { z } from "zod";
const max = 8 * 1024 * 1024;
const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Resource-Policy": "same-origin",
};
const reject = (status: number) => new Response(null, { status, headers });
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
  if (!reader) throw Error();
  const data: Buffer[] = [];
  let n = 0;
  for (;;) {
    const r = await reader.read();
    if (r.done) break;
    n += r.value.length;
    if (n > max) {
      await reader.cancel();
      throw Error();
    }
    data.push(Buffer.from(r.value));
  }
  return Buffer.concat(data);
}
// Only a server-configured executable, fixed demuxers and pipes. No URLs or user filenames.
async function normalize(bytes: Buffer, mime: string) {
  const ff = process.env["CHAT_FFMPEG"];
  if (!ff || !process.getBuiltinModule || !validInput(mime, bytes)) throw Error();
  const { spawn } = process.getBuiltinModule("node:child_process");
  const photo = mime.startsWith("image/"),
    voice = mime.startsWith("audio/");
  const kind = photo ? "image/jpeg" : voice ? "audio/mp4" : "video/mp4";
  const encode = photo
    ? [
        "-map",
        "0:v:0",
        "-frames:v",
        "1",
        "-vf",
        "scale=1280:1280:force_original_aspect_ratio=decrease",
        "-c:v",
        "mjpeg",
        "-q:v",
        "4",
        "-f",
        "image2pipe",
      ]
    : [
        ...(voice
          ? ["-map", "0:a:0", "-vn", "-ac", "1", "-t", "60"]
          : [
              "-map",
              "0:v:0",
              "-map",
              "0:a:0?",
              "-t",
              "20",
              "-vf",
              "scale=640:640:force_original_aspect_ratio=decrease:force_divisible_by=2,fps=24",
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
        "frag_keyframe+empty_moov",
        "-f",
        "mp4",
      ];
  const out = await new Promise<Buffer>((resolve, reject) => {
    const child = spawn(
      ff,
      [
        "-v",
        "error",
        "-nostdin",
        "-xerror",
        "-max_alloc",
        "67108864",
        "-threads",
        "1",
        "-protocol_whitelist",
        "pipe",
        "-f",
        formats[mime]!,
        "-i",
        "pipe:0",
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
        stdio: ["pipe", "pipe", "ignore"],
      },
    );
    const chunks: Buffer[] = [];
    let n = 0;
    const timer = setTimeout(() => child.kill("SIGKILL"), 20000);
    child.stdout.on("data", (b: Buffer) => {
      n += b.length;
      if (n > 2097152) child.kill("SIGKILL");
      else chunks.push(b);
    });
    child.on("error", () => reject(Error()));
    child.stdin.on("error", () => {});
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0 || !n || n > 2097152) reject(Error());
      else resolve(Buffer.concat(chunks));
    });
    child.stdin.end(bytes);
  });
  return { kind, content: out };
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
    const { error } = await bucket().remove(["v1/" + token]);
    if (!error) await call("released", { token });
  }
  return false;
}

async function storeMedia(
  call: Call,
  file: Awaited<ReturnType<typeof normalize>>,
  digest: string,
  signal: AbortSignal,
) {
  const { kind, content } = file;
  const result = (await call("reserve", {
    kind,
    digest,
    byte_count: content.length,
    sha: await hash(content),
  })) as { limited?: boolean; committed?: boolean; ticket?: string };
  if (result.limited) return reject(507);
  if (!result.committed) {
    const token = z.string().uuid().parse(result.ticket);
    try {
      if (signal.aborted) throw Error();
      const { error } = await bucket().upload("v1/" + token, new Uint8Array(content), {
        contentType: kind,
        cacheControl: "0",
        upsert: false,
        metadata: { attempt: token },
      });
      if (error || signal.aborted) throw Error();
      if ((await call("commit", { token })) !== true) throw Error();
    } catch {
      if (!(await compensate(call, token))) return reject(503);
    }
  }
  return new Response(null, { status: 201, headers });
}
export async function mediaRequest(req: Request) {
  const auth = req.headers.get("authorization");
  const id = z.string().uuid();
  const c = req.headers.get("x-thread"),
    m = req.headers.get("x-message");
  if (!auth?.startsWith("Bearer ") || !id.safeParse(c).success || !id.safeParse(m).success)
    return reject(401);
  try {
    const {
      data: { user },
      error,
    } = await supabaseAdmin.auth.getUser(auth.slice(7));
    if (error || !user) return reject(401);
    async function call(op: string, extra = {}) {
      const r = (await supabaseAdmin.rpc(
        "chat_media_v1" as never,
        { actor_id: user!.id, c, m, op, ...extra } as never,
      )) as unknown as { data: unknown; error: unknown };
      if (r.error || !r.data) throw Error();
      return r.data;
    }
    if (req.method === "GET") {
      const file = (await call("read")) as { type: string; key: string; size: number; sha: string };
      const stored = await bucket().download(file.key);
      if (stored.error || stored.data.size !== file.size) return reject(503);
      const bytes = Buffer.from(await stored.data.arrayBuffer());
      if ((await hash(bytes)) !== file.sha) return reject(503);
      return new Response(new Uint8Array(bytes), {
        headers: { ...headers, "Content-Type": file.type },
      });
    }
    const mime = req.headers.get("content-type")?.split(";")[0] ?? "";
    if (!Object.hasOwn(formats, mime) || Number(req.headers.get("content-length")) > max)
      return reject(415);
    await call("check");
    if (!process.env["CHAT_FFMPEG"]) return reject(503);
    const now = Date.now();
    for (const [k, v] of attempts) if (v < now) attempts.delete(k);
    if (attempts.has(user.id) || busy) return reject(429);
    attempts.set(user.id, now + 3500);
    const data = await bounded(req);
    if (busy) return reject(429);
    busy = true;
    try {
      const digest = await hash(data);
      const file = await normalize(data, mime);
      if (req.signal.aborted) return reject(409);
      return await storeMedia(call, file, digest, req.signal);
    } finally {
      busy = false;
    }
  } catch {
    return reject(400);
  }
}
