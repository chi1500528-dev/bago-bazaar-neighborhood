import { AwsV4Signer } from "aws4fetch";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { evidenceJpeg } from "./chat-media.server";

const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Resource-Policy": "same-origin",
};
const cap = 131072;
const hash = (b: Buffer) =>
  process.getBuiltinModule("node:crypto").createHash("sha256").update(b).digest("hex");
const schema = z
  .object({
    code: z
      .string()
      .regex(/^[A-Za-z0-9_-]{43}$/)
      .optional(),
    shop: z.string().uuid().optional(),
    method: z.string().max(48).optional(),
    ident: z.string().uuid().optional(),
    rev: z.number().int().nonnegative().optional(),
    id: z.string().uuid().optional(),
    jpeg: z.string().max(174764).optional(),
  })
  .strict();
type Ticket = { id: string; sha: string; bytes: number; reuse?: boolean };

function config() {
  const accessKeyId = process.env["PAY_R2_ACCESS_KEY_ID"],
    secretAccessKey = process.env["PAY_R2_SECRET_ACCESS_KEY"],
    account = process.env["PAY_R2_ACCOUNT_ID"];
  if (
    !account ||
    !/^[a-f0-9]{32}$/.test(account) ||
    !accessKeyId ||
    !secretAccessKey ||
    accessKeyId === process.env["CHAT_R2_ACCESS_KEY_ID"] ||
    !["read", "open"].includes(process.env["PAY_EVIDENCE_MODE"] ?? "")
  )
    return null;
  return { accessKeyId, secretAccessKey, account };
}
async function object(method: "PUT" | "GET" | "DELETE", id: string, data?: Buffer) {
  const cfg = config();
  if (!cfg || !z.string().uuid().safeParse(id).success) throw Error();
  const url = "https://" + cfg.account + ".r2.cloudflarestorage.com/bago-payment-evidence/v1/" + id;
  const signed = await new AwsV4Signer({
    url,
    method,
    service: "s3",
    region: "auto",
    accessKeyId: cfg.accessKeyId,
    secretAccessKey: cfg.secretAccessKey,
    headers: data
      ? {
          "Content-Type": "image/jpeg",
          "If-None-Match": "*",
          "X-Amz-Content-Sha256": hash(data),
          "Cache-Control": "private, no-store",
        }
      : {},
    allHeaders: true,
  }).sign();
  const res = await fetch(url, {
    method,
    headers: signed.headers,
    body: data ? new Uint8Array(data) : null,
    redirect: "error",
    signal: AbortSignal.timeout(12000),
    cache: "no-store",
  });
  if (!res.ok) throw Error();
  return res;
}
async function meter(who: string | null, guest_hash: string | null, op: string, a: object) {
  const { data, error } = await supabaseAdmin.rpc(
    "evidence_v1" as never,
    { who, guest_hash, op, a } as never,
  );
  if (error) throw Error();
  return data as unknown as Ticket;
}
// Operator only. No HTTP cleanup action. Keep reservation until DELETE succeeds.
export async function cleanupOne() {
  if (!config()) throw Error();
  const stale = await meter(null, null, "reap", {});
  if (!stale) return false;
  await object("DELETE", stale.id);
  await meter(null, null, "deleted", { id: stale.id });
  return true;
}
async function bytes(req: Request | Response, max: number) {
  const reader = req.body?.getReader();
  if (!reader || Number(req.headers.get("content-length")) > max) throw Error();
  const chunks: Buffer[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks);
    n += value.length;
    if (n > max) {
      await reader.cancel();
      throw Error();
    }
    chunks.push(Buffer.from(value));
  }
}
function check(b: Buffer) {
  if (
    b.length < 128 ||
    b.length > cap ||
    b.readUInt16BE(0) !== 0xffd8 ||
    b.readUInt16BE(b.length - 2) !== 0xffd9
  )
    throw Error();
  let frame = false;
  for (let i = 2; i + 10 < b.length;) {
    const marker = b.readUInt16BE(i),
      n = b.readUInt16BE(i + 2);
    if (n < 2 || i + 2 + n >= b.length) throw Error();
    if (marker === 0xffc0 || marker === 0xffc2) {
      if (
        frame ||
        n < 11 ||
        [b.readUInt16BE(i + 5), b.readUInt16BE(i + 7)].some((x) => x < 1 || x > 1280)
      )
        throw Error();
      frame = true;
    } else if (marker === 0xffda && frame && n >= 8) return;
    else if (
      ![0xffc4, 0xffdb, 0xffdd, 0xfffe].includes(marker) &&
      (marker < 0xffe0 || marker > 0xffef)
    )
      throw Error();
    i += 2 + n;
  }
  throw Error();
}
export async function evidenceRequest(req: Request) {
  try {
    const open =
      !!config() && process.env["PAY_EVIDENCE_MODE"] === "open" && !!process.env["CHAT_FFMPEG"];
    if (req.method === "GET") return Response.json({ open }, { headers });
    if (
      !config() ||
      req.headers.get("sec-fetch-site") === "cross-site" ||
      req.headers.get("content-type") !== "application/json"
    )
      throw Error();
    const { code, jpeg, ...scope } = schema.parse(
      JSON.parse((await bytes(req, 180000)).toString()),
    );
    let who = null,
      guest = null;
    if (code) {
      if (
        !["open", "tracking"].includes(process.env["GUEST_CHECKOUT_MODE"] ?? "") ||
        scope.shop ||
        scope.ident
      )
        throw Error();
      const quota = await supabaseAdmin.rpc("guest_budget" as never, { p_action: "find" } as never);
      if (quota.error || quota.data !== true) throw Error();
      guest = hash(Buffer.from(code));
    } else {
      const token = req.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
      if (!token) throw Error();
      const auth = await supabaseAdmin.auth.getUser(token);
      if (auth.error || !auth.data.user) throw Error();
      who = auth.data.user.id;
    }
    const call = (op: string, a: object) => meter(who, guest, op, { ...scope, ...a });
    if (scope.id && !jpeg) {
      const ticket = await call("read", {});
      const file = await bytes(await object("GET", ticket.id), cap);
      if (file.length !== ticket.bytes || hash(file) !== ticket.sha) throw Error();
      return new Response(new Uint8Array(file), {
        headers: { ...headers, "Content-Type": "image/jpeg" },
      });
    }
    if (!open || !jpeg || scope.id) throw Error();
    const raw = Buffer.from(jpeg, "base64");
    check(raw);
    const { id, reuse } = await call("reserve", { fingerprint: hash(raw) });
    if (!reuse) {
      const file = Buffer.from(await evidenceJpeg(raw, req.signal));
      check(file);
      await object("PUT", id, file);
      await call("finish", { id, sha: hash(file), bytes: file.length });
    }
    return Response.json({ id }, { headers });
  } catch {
    return Response.json({ error: "unavailable" }, { headers, status: 403 });
  }
}
