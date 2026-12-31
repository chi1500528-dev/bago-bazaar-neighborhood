import { AwsV4Signer } from "aws4fetch";
import { SaxesParser } from "saxes";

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

function signer(urlSuffix: string, method: string, headers: Record<string, string>) {
  if (!r2Ready()) throw Error("storage");
  return new AwsV4Signer({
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
      ".r2.cloudflarestorage.com/bago-chat-private" +
      urlSuffix,
  }).sign();
}

// Only complete, non-truncated responses can close an inventory scan.
// XML is provider input. Reject DTDs, unknown object shapes and missing sizes.
export function parseInventory(xml: string) {
  const parser = new SaxesParser();
  let root = "",
    text = "",
    truncated = "",
    cursor = "",
    count = "",
    bucket = "";
  const stack: string[] = [];
  const entries: string[] = [];
  let key = "",
    size = "",
    storageClass = "";
  const fail = () => {
    throw Error("inventory");
  };
  parser.on("doctype", fail);
  parser.on("opentag", (tag) => {
    if (!stack.length) root = tag.name;
    if (stack.length > 6) fail();
    stack.push(tag.name);
    if (tag.name === "Contents") {
      key = size = storageClass = "";
    }
    text = "";
  });
  parser.on("text", (value) => {
    text += value;
  });
  parser.on("closetag", (tag) => {
    const name = tag.name;
    if (stack.length === 2) {
      if (name === "Name") bucket = text;
      if (name === "IsTruncated") truncated = text;
      if (name === "NextContinuationToken") cursor = text;
      if (name === "KeyCount") count = text;
      if (name === "Contents") {
        if (
          !/^v1\/[a-f0-9-]{36}$/.test(key) ||
          !/^[1-9][0-9]{0,6}$/.test(size) ||
          Number(size) > 2097152 ||
          storageClass !== "STANDARD"
        )
          fail();
        entries.push(key.slice(3) + ":" + size);
      }
    } else if (stack.length === 3 && stack[1] === "Contents") {
      if (name === "Key") key = text;
      if (name === "Size") size = text;
      if (name === "StorageClass") storageClass = text;
    }
    stack.pop();
  });
  parser.write(xml).close();
  if (
    root !== "ListBucketResult" ||
    bucket !== "bago-chat-private" ||
    count !== String(entries.length) ||
    entries.length > 1000 ||
    !["true", "false"].includes(truncated) ||
    (truncated === "true") !== !!cursor ||
    cursor.length > 4096
  )
    fail();
  return { entries, cursor };
}

async function listPage(cursor: string, signal: AbortSignal) {
  const query = new URLSearchParams({ "list-type": "2", "max-keys": "1000" });
  if (cursor) query.set("continuation-token", cursor);
  const { url, headers } = await signer("?" + query.toString(), "GET", {});
  return new Promise<string>((resolve, reject) => {
    const req = process.getBuiltinModule("node:https").request(
      url,
      {
        method: "GET",
        agent: false,
        headers: Object.fromEntries(headers),
        signal: AbortSignal.any([signal, AbortSignal.timeout(7000)]),
      },
      (res) => {
        const fail = () => {
          res.destroy();
          reject(Error("inventory"));
        };
        res.on("error", () => reject(Error("inventory")));
        if (res.statusCode !== 200) return fail();
        let total = 0;
        const chunks: Buffer[] = [];
        res.on("data", (b: Buffer) => {
          total += b.length;
          if (total > 1048576) return fail();
          chunks.push(b);
        });
        res.on("end", () => {
          if (!res.complete) return fail();
          resolve(Buffer.concat(chunks).toString("utf8"));
        });
      },
    );
    req.on("error", () => reject(Error("inventory")));
    req.end();
  });
}

export async function refreshInventory(
  call: (op: string, extra?: Record<string, unknown>) => Promise<unknown>,
  signal: AbortSignal,
) {
  let cursor = "",
    token: string | undefined;
  const parts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const bill = (await call("inventory", token ? { token } : {})) as {
      fresh?: boolean;
      scan?: string;
      available?: boolean;
    };
    if (bill.fresh === true) return;
    if (!bill.available || !bill.scan || (token && bill.scan !== token)) throw Error("inventory");
    token = bill.scan;
    const page = parseInventory(await listPage(cursor, signal));
    parts.push(...page.entries);
    if (parts.length > 8192) throw Error("inventory");
    if (!page.cursor) {
      const result = (await call("listed", { token, parts })) as { fresh?: boolean };
      if (result.fresh !== true) throw Error("inventory");
      return;
    }
    if (page.cursor === cursor) throw Error("inventory");
    cursor = page.cursor;
  }
  throw Error("inventory");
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
  const { url, headers: signed } = await signer("/" + file.key, method, headers);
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
