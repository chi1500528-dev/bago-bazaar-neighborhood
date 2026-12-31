import { AwsV4Signer } from "aws4fetch";

const blockSize = 65536;
export type R2File = {
  key: string;
  size: number;
  sha: string;
  blocks: string[];
  type: string;
};
export function r2Ready() {
  return (
    /^[a-f0-9]{32}$/.test(process.env["CHAT_R2_ACCOUNT_ID"] ?? "") &&
    !!process.env["CHAT_R2_ACCESS_KEY_ID"]?.trim() &&
    !!process.env["CHAT_R2_SECRET_ACCESS_KEY"]?.trim() &&
    !!process.getBuiltinModule
  );
}
export function digest(data: Buffer) {
  return process.getBuiltinModule("node:crypto").createHash("sha256").update(data).digest("hex");
}
export function blockHashes(bytes: Buffer) {
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += blockSize)
    parts.push(digest(bytes.subarray(i, i + blockSize)));
  return parts;
}

// One signed request for each prepaid operation. No redirects, automatic
// reconnects, SDK retries, bucket discovery or presigned URLs.
async function request(file: R2File, signal: AbortSignal, body?: Buffer, range?: [number, number]) {
  if (!r2Ready() || !/^v1\/[a-f0-9-]{36}$/.test(file.key) || signal.aborted) throw Error("storage");
  const headers: Record<string, string> = {};
  const method = body ? "PUT" : "GET";
  if (body) {
    headers["Content-Type"] = file.type;
    headers["Content-Length"] = String(body.length);
    headers["If-None-Match"] = "*";
    headers["X-Amz-Content-Sha256"] = file.sha;
    headers["X-Amz-Storage-Class"] = "STANDARD";
    headers["Cache-Control"] = "private, no-store";
  }
  if (range) headers["Range"] = "bytes=" + range[0] + "-" + range[1];
  const { url, headers: signed } = await new AwsV4Signer({
    service: "s3",
    region: "auto",
    allHeaders: true,
    method,
    headers,
    accessKeyId: process.env["CHAT_R2_ACCESS_KEY_ID"]!,
    secretAccessKey: process.env["CHAT_R2_SECRET_ACCESS_KEY"]!,
    url:
      "https://" +
      process.env["CHAT_R2_ACCOUNT_ID"] +
      ".r2.cloudflarestorage.com/bago-chat-private/" +
      file.key,
  }).sign();
  const expected = range ? range[1] - range[0] + 1 : file.size;
  const timeout = AbortSignal.timeout(25000);
  return new Promise<Buffer>((resolve, reject) => {
    const req = process.getBuiltinModule("node:https").request(
      url,
      {
        agent: false,
        method,
        headers: Object.fromEntries(signed),
        signal: AbortSignal.any([signal, timeout]),
      },
      (res) => {
        const fail = () => {
          res.destroy();
          reject(Error("storage"));
        };
        res.on("error", () => reject(Error("storage")));
        if (body) {
          // A retry may find its earlier immutable object. Always verify it.
          if (res.statusCode !== 200 && res.statusCode !== 412) return fail();
          res.destroy();
          resolve(Buffer.alloc(0));
          return;
        }
        if (
          res.statusCode !== (range ? 206 : 200) ||
          Number(res.headers["content-length"]) !== expected ||
          (range &&
            res.headers["content-range"] !== "bytes " + range[0] + "-" + range[1] + "/" + file.size)
        )
          return fail();
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > expected) return fail();
          chunks.push(chunk);
        });
        res.on("end", () => {
          if (!res.complete || size !== expected) return fail();
          resolve(Buffer.concat(chunks));
        });
      },
    );
    req.on("error", () => reject(Error(timeout.aborted ? "timeout" : "storage")));
    req.end(body);
  });
}

export async function putVerified(file: R2File, bytes: Buffer, signal: AbortSignal) {
  if (bytes.length !== file.size || digest(bytes) !== file.sha) throw Error("storage");
  await request(file, signal, bytes);
  const stored = await request(file, signal);
  if (digest(stored) !== file.sha) throw Error("storage");
}

// Expand a seek only to the enclosing hash blocks. Never serve an unchecked
// partial response, including when an upstream ignores Range.
export async function readVerified(file: R2File, start: number, end: number, signal: AbortSignal) {
  const lo = Math.floor(start / blockSize) * blockSize;
  const hi = Math.min(file.size, Math.ceil((end + 1) / blockSize) * blockSize) - 1;
  const partial = lo !== 0 || hi !== file.size - 1;
  const bytes = await request(file, signal, undefined, partial ? [lo, hi] : undefined);
  if (
    (!partial && digest(bytes) !== file.sha) ||
    blockHashes(bytes).some((hash, i) => hash !== file.blocks[i + lo / blockSize])
  )
    throw Error("storage");
  return new Uint8Array(bytes.subarray(start - lo, end - lo + 1));
}
