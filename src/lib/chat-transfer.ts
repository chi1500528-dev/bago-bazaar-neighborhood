const errors = {
  paused: "chat.media.paused",
  daily: "chat.media.daily",
  capacity: "chat.media.capacity",
  busy: "chat.media.busy",
  network: "chat.media.network",
  storage: "chat.media.storage",
  timeout: "chat.media.timeout",
  access: "chat.media.access",
  session: "chat.media.session",
  size: "chat.media.size",
  duration: "chat.media.duration",
  format: "chat.media.format",
  processing: "chat.media.encodeError",
  cancelled: "chat.media.cancelled",
} as const;
export type MediaIssue = (typeof errors)[keyof typeof errors];
export function issue(e: unknown): MediaIssue {
  const code =
    e instanceof Error
      ? e.name === "AbortError"
        ? "cancelled"
        : e.name === "TimeoutError"
          ? "timeout"
          : e.message
      : "network";
  return Object.hasOwn(errors, code) ? errors[code as keyof typeof errors] : errors.network;
}
export type Address = { token: string; c: string; id: string; reply?: string | undefined };
function headers({ token, c, id, reply }: Address) {
  return {
    Authorization: "Bearer " + token,
    "X-Thread": c,
    "X-Message": id,
    ...(reply ? { "X-Reply": reply } : {}),
  };
}
function failure(status: number, reason: string | null) {
  return new Error(
    reason ??
      (
        {
          401: "session",
          403: "access",
          413: "size",
          415: "format",
          429: "busy",
          507: "capacity",
        } as Record<number, string>
      )[status] ??
      "network",
  );
}
export async function available(address: Address, signal: AbortSignal, estimate = 1) {
  const res = await fetch("/api/chat-media", {
    cache: "no-store",
    headers: { ...headers(address), "X-Media-Check": "1", "X-Media-Estimate": String(estimate) },
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
  });
  if (res.status === 200 && res.headers.get("X-Media-Committed") === "1") return "committed";
  if (res.status !== 204) throw failure(res.status, res.headers.get("X-Media-Error"));
  return "ready";
}

export async function transfer(
  address: Address,
  blob: Blob,
  signal: AbortSignal,
  progress: (value: number) => void,
  caption = "",
) {
  // Resolve a lost acknowledgement using the original ID, even if quota is now exhausted.
  // Advisory projected size, never the final quota decision. Do not charge
  // original camera bitrate against the normalized sender allowance.
  const estimate = Math.max(
    1,
    Math.min(
      blob.size,
      blob.type.startsWith("video") ? 1470000 : blob.type.startsWith("audio") ? 360000 : 300000,
    ),
  );
  const prefix = new TextEncoder().encode(caption);
  if (prefix.length + blob.size > 8388608) throw Error("size");
  if ((await available(address, signal, estimate)) === "committed") return;
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const x = new XMLHttpRequest();
    let timer: number,
      expired = false;
    const arm = (ms: number) => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        expired = true;
        x.abort();
      }, ms);
    };
    const abort = () => x.abort();
    x.open("POST", "/api/chat-media");
    Object.entries(headers(address)).forEach(([k, v]) => x.setRequestHeader(k, v));
    x.setRequestHeader("X-Media-Estimate", String(estimate));
    x.setRequestHeader("Content-Type", blob.type.split(";")[0]!);
    x.timeout = 285000;
    x.upload.onprogress = (e) => {
      arm(30000);
      if (e.lengthComputable) progress(Math.min(99, Math.floor((e.loaded / e.total) * 100)));
    };
    x.upload.onload = () => {
      arm(80000);
      progress(100);
    };
    x.ontimeout = () => {
      expired = true;
    };
    x.onloadend = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      if (x.status === 201) resolve();
      else
        reject(
          failure(
            x.status,
            signal.aborted
              ? "cancelled"
              : expired
                ? "timeout"
                : x.getResponseHeader("X-Media-Error"),
          ),
        );
    };
    signal.addEventListener("abort", abort, { once: true });
    arm(30000);
    progress(0);
    // Keep text out of headers, request URLs and access logs.
    if (caption) {
      x.setRequestHeader("X-Caption-Bytes", String(prefix.length));
      x.send(new Blob([prefix, blob]));
    } else x.send(blob);
  });
}

export async function prepare(blob: Blob, signal: AbortSignal) {
  const mime = blob.type.split(";")[0]!;
  if (!blob.size || blob.size > 8388608) throw Error("size");
  if (
    ![
      "image/jpeg",
      "image/webp",
      "image/png",
      "video/mp4",
      "video/webm",
      "audio/webm",
      "audio/mp4",
      "audio/ogg",
    ].includes(mime)
  )
    throw Error("format");
  if (mime.startsWith("audio")) return blob; // Recorded here, bounded again in the encoder.
  const url = URL.createObjectURL(blob);
  const el = mime.startsWith("video") ? document.createElement("video") : new Image();
  try {
    await new Promise<void>((ok, fail) => {
      const cancel = () => finish("cancelled");
      const timer = setTimeout(() => finish("format"), 12000);
      function finish(reason?: string) {
        clearTimeout(timer);
        signal.removeEventListener("abort", cancel);
        if (reason) fail(Error(reason));
        else ok();
      }
      signal.addEventListener("abort", cancel, { once: true });
      el.onerror = () => finish("format");
      if (el instanceof HTMLVideoElement) {
        el.preload = "metadata";
        el.onloadedmetadata = () => {
          if (el.duration > 20 && Number.isFinite(el.duration)) finish("duration");
          else if (!Number.isFinite(el.duration) || el.duration <= 0 || !el.videoWidth)
            finish("format");
          else finish();
        };
      } else el.onload = () => finish();
      el.src = url;
    });
    signal.throwIfAborted();
    if (el instanceof HTMLVideoElement) return blob;
    const factor = Math.min(1, 1440 / Math.max(el.naturalWidth, el.naturalHeight));
    if (factor === 1 && blob.size < 300000) return blob;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(el.naturalWidth * factor));
    canvas.height = Math.max(1, Math.round(el.naturalHeight * factor));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("processing");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
    const resized = await new Promise<Blob>((ok, fail) =>
      canvas.toBlob((b) => (b ? ok(b) : fail(Error("processing"))), "image/jpeg", 0.88),
    );
    return resized.size < blob.size ? resized : blob;
  } finally {
    el.removeAttribute("src");
    URL.revokeObjectURL(url);
  }
}

export async function readPart(
  address: Address,
  mime: string,
  signal: AbortSignal,
  start?: number,
) {
  const response = await fetch("/api/chat-media", {
    cache: "no-store",
    headers: {
      ...headers(address),
      ...(start === undefined
        ? {}
        : { Range: start === 0 ? "bytes=0-196607" : "bytes=" + start + "-" }),
    },
    signal: AbortSignal.any([signal, AbortSignal.timeout(90000)]),
  });
  if (!response.ok) throw failure(response.status, response.headers.get("X-Media-Error"));
  if (response.headers.get("content-type") !== mime) throw Error("format");
  const bytes = await response.arrayBuffer();
  if (!bytes.byteLength || bytes.byteLength > 2097152) throw Error("storage");
  if (response.status === 200 && !start) return { bytes, total: bytes.byteLength };
  const m = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get("Content-Range") ?? "");
  if (
    !m ||
    Number(m[1]) !== start ||
    Number(m[2]) + 1 !== start + bytes.byteLength ||
    Number(m[3]) > 2097152 ||
    Number(m[2]) >= Number(m[3])
  )
    throw Error("storage");
  return { bytes, total: Number(m[3]) };
}

// Serialize automatic previews on weak links. Every display is authorized by
// the relay, including server cache hits. Never persist bytes in browser storage.
let queue = Promise.resolve();
export function poster(address: Address, signal: AbortSignal) {
  const job = queue.then(async () => {
    signal.throwIfAborted();
    const response = await fetch("/api/chat-media", {
      cache: "no-store",
      headers: { ...headers(address), "X-Media-Preview": "1" },
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    });
    if (!response.ok) throw failure(response.status, response.headers.get("X-Media-Error"));
    if (response.headers.get("Content-Type") !== "image/jpeg") throw Error("format");
    const blob = await response.blob();
    if (!blob.size || blob.size > 65536) throw Error("storage");
    return { blob, seconds: Number(response.headers.get("X-Media-Seconds")) };
  });
  queue = job.then(
    () => {},
    () => {},
  );
  return job;
}
