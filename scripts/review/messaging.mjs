// Runner-only integration. Never accept database targets or service keys from the caller.
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { createClient } from "@supabase/supabase-js";

import { checkStorage, options } from "./storage.mjs";

const api = "http://127.0.0.1:54321";
const env = { PATH: "/usr/bin:/bin", LANG: "C.UTF-8" };
let stage = "isolation";
function sql(input) {
  return execFileSync(
    "/usr/bin/psql",
    [
      "-XAtqw",
      "-h",
      "127.0.0.1",
      "-p",
      "54322",
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
    ],
    { env: { ...env, PGPASSWORD: "postgres" }, input, encoding: "utf8", stdio: "pipe" },
  ).trim();
}
function apply(name) {
  stage = name;
  sql(readFileSync("supabase/" + name, "utf8"));
}
async function success(request) {
  const { data, error } = await request;
  if (error) throw Error("Unexpected API failure", { cause: error.code });
  return data;
}
async function denied(request, ...codes) {
  const { data, error } = await request;
  assert.equal(data, null);
  assert.ok(error && codes.includes(error.code));
}
async function reload(probe) {
  sql("notify pgrst, 'reload schema';");
  for (let i = 0; i < 40; i++) {
    const { error } = await probe();
    if (!error) return;
    if (!["PGRST202", "PGRST205", "PGRST002"].includes(error.code))
      throw Error("Probe failed", { cause: error.code });
    await sleep(500);
  }
  throw Error("PostgREST timeout");
}

async function main() {
  assert.equal(process.env.GITHUB_ACTIONS, "true");
  assert.equal(process.env.RUNNER_ENVIRONMENT, "github-hosted");
  assert.equal(process.env.GITHUB_REF, "refs/heads/ci/bago-messaging-review");
  assert.ok(!process.env.SUPABASE_URL && !process.env.SUPABASE_SERVICE_ROLE_KEY);
  const local = JSON.parse(
    readFileSync(process.env.RUNNER_TEMP + "/bago-review/status.json", "utf8"),
  );
  assert.equal(local.API_URL, api);
  assert.equal(local.DB_URL, "postgresql://postgres:postgres@127.0.0.1:54322/postgres");
  assert.ok(local.ANON_KEY && local.SERVICE_ROLE_KEY);
  const fetchLocal = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    assert.equal(new URL(input instanceof Request ? input.url : input).origin, api);
    return fetchLocal(input, { ...init, redirect: "error" });
  };
  assert.equal(sql("select count(*) from auth.users"), "0");
  assert.equal(sql("select to_regclass('public.shops') is null"), "t");
  process.env.SUPABASE_URL = api;
  process.env.SUPABASE_SERVICE_ROLE_KEY = local.SERVICE_ROLE_KEY;
  process.env.CHAT_FFMPEG = "/usr/bin/ffmpeg";
  const { mediaRequest } = await import("./handler.mjs");

  const schema = readdirSync("supabase/migrations")
    .filter((x) => x.endsWith(".sql"))
    .sort();
  assert.equal(schema.length, 21, "Review baseline before running with new migrations");
  for (const file of schema) {
    if (file.startsWith("20261215212839_")) apply("pending/mobile-home.sql");
    apply("migrations/" + file);
  }
  for (const script of [
    "merchandise-only",
    "staff-access",
    "reporting",
    "staff-reports",
    "staff-workspace",
    "guest-checkout",
  ]) {
    apply("pending/" + script + ".sql");
  }

  stage = "synthetic Auth and shop fixtures";
  const client = (key = local.ANON_KEY) =>
    createClient(api, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  const admin = client(local.SERVICE_ROLE_KEY);
  async function account(login = true) {
    const credentials = { email: randomUUID() + "@example.com", password: randomUUID() + "aA1!" };
    const { user } = await success(
      admin.auth.admin.createUser({ ...credentials, email_confirm: true }),
    );
    if (!login) return user;
    const db = client();
    const { session } = await success(db.auth.signInWithPassword(credentials));
    assert.equal(session.user.id, user.id);
    return { id: user.id, db, token: session.access_token };
  }
  const customer = await account(),
    owner = await account(),
    staff = await account(),
    other = await account();
  const approver = await account(false);
  const shop = randomUUID(),
    shopB = randomUUID(),
    member = randomUUID();
  sql(`insert into public.user_roles(user_id,role) values ('${approver.id}','admin');
    insert into public.shops(id,name,slug,owner_id) values
    ('${shop}','Fixture A','fixture-a','${owner.id}'),('${shopB}','Fixture B','fixture-b','${other.id}');
    set request.jwt.claim.sub='${approver.id}';
    update public.shops set status='approved' where id in ('${shop}','${shopB}');
    insert into staff_access.members(id,shop_id,owner_id,account_id,display_name,email,tools)
    select '${member}','${shop}','${owner.id}',id,'Test staff',email,array['chat'] from auth.users where id='${staff.id}';`);
  await reload(() => customer.db.from("conversations").select("id").limit(1));
  const thread = async (shop_id) =>
    (
      await success(
        customer.db
          .from("conversations")
          .insert({ shop_id, customer_id: customer.id })
          .select("id")
          .single(),
      )
    ).id;
  const c = await thread(shop),
    otherThread = await thread(shopB);
  const send = (person, body) =>
    person.db.from("messages").insert({ conversation_id: c, body }).select("id").single();
  const read = (person, id) => success(person.db.from("messages").select("body").eq("id", id));
  const legacy = (await success(send(customer, "Legacy"))).id;
  assert.deepEqual(await read(owner, legacy), [{ body: "Legacy" }]);
  console.log("PASS local Auth, two shops and pre-migration text");

  await success(admin.storage.createBucket("chat-private", options));
  apply("pending/chat-controls.sql");
  apply("pending/chat-interactions.sql");
  sql("update bm_chat.capacity set budget=134217728,reviewed_at=now()");
  stage = "RLS and Staff";
  const act = (person, op, m = null, thread = c) =>
    person.db.rpc("chat_action_v1", { op, c: thread, m, txt: "Edited", ids: m ? [m] : [] });
  await reload(() => act(customer, "clears"));
  const workspace = (op, id = c) =>
    staff.db.rpc("staff_workspace_v1", {
      p_member: member,
      p_slug: "fixture-a",
      op,
      a: { id, key: randomUUID(), body: "Staff reply" },
    });
  assert.deepEqual(await read(owner, legacy), [{ body: "Legacy" }]);
  assert.deepEqual(await read(other, legacy), []);
  assert.deepEqual(await read(staff, legacy), []);
  assert.ok((await success(workspace("messages"))).some((x) => x.id === legacy));
  assert.equal(await success(workspace("messages", otherThread)), null);
  const reply = await success(workspace("send"));
  assert.equal(reply.sender_id, staff.id);
  assert.deepEqual(await read(customer, reply.id), [{ body: "Staff reply" }]);
  await denied(act(staff, "state", null, otherThread), "P0001");
  await denied(act(other, "state"), "P0001");
  const mediaRpc = (db) =>
    db.rpc("chat_media_v1", { actor_id: customer.id, c, m: legacy, op: "check" });
  await denied(mediaRpc(client()), "42501", "PGRST202");
  await denied(mediaRpc(customer.db), "42501", "PGRST202");
  assert.equal(await success(mediaRpc(admin)), true);
  console.log("PASS RLS, Staff reply, shop isolation and service-only RPC");

  const context = (person, op, m = legacy, extra = {}) =>
    person.db.rpc("chat_context_v1", { op, c, m, ids: [m], ...extra });
  await reload(() => context(customer, "state"));
  await denied(context(other, "pin"), "P0001");
  await success(context(staff, "pin"));
  assert.equal((await success(context(customer, "state"))).pin.id, legacy);
  const staffKey = randomUUID();
  const quote = () =>
    context(staff, "reply", staffKey, {
      target: legacy,
      txt: "Test quote",
      member_id: member,
      slug: "fixture-a",
    });
  const quoted = await success(quote());
  assert.equal((await success(quote())).id, quoted.id);
  assert.equal(
    (await success(context(owner, "state", quoted.id))).quotes[quoted.id].text,
    "Legacy",
  );
  await success(context(owner, "unpin"));
  await denied(
    customer.db.rpc("chat_transfer_v1", { actor_id: customer.id, c, m: legacy, op: "check" }),
    "42501",
    "PGRST202",
  );
  stage = "message controls";
  const id = (await success(send(owner, "Reply"))).id;
  await denied(act(customer, "edit", id), "P0001");
  await denied(act(customer, "unsend", id), "P0001");
  await success(act(owner, "edit", id));
  assert.equal((await success(act(customer, "state", id))).items[id].body, "Edited");
  await success(act(customer, "report", id));
  await success(act(owner, "unsend", id));
  assert.deepEqual(await read(customer, id), [{ body: "[Removed]" }]);
  sql(`update public.messages set created_at=now()-interval '16 minutes' where id='${legacy}'`);
  for (const op of ["edit", "unsend"]) await denied(act(customer, op, legacy), "P0001");
  await success(act(customer, "block"));
  await denied(send(owner, "Blocked"), "P0001");
  await success(act(customer, "unblock"));
  await success(send(owner, "Unblocked"));
  console.log("PASS edits, sender and time limits, unsend, report and block");

  const media = (person, m, type, body) =>
    mediaRequest(
      new Request(api + "/chat-media", {
        method: type ? "POST" : "GET",
        body,
        headers: {
          authorization: "Bearer " + person.token,
          "x-thread": c,
          "x-message": m,
          "content-type": type ?? "",
        },
      }),
    );
  const samples = [
    [
      customer,
      owner,
      "image/jpeg",
      "image/jpeg",
      "color=s=96x64:d=0.2",
      "-frames:v 1 -c:v mjpeg -f image2pipe",
      "mjpeg",
    ],
    [
      owner,
      customer,
      "video/webm",
      "video/mp4",
      "testsrc2=s=96x64:d=0.5",
      "-c:v libvpx -f webm",
      "h264",
    ],
    [
      staff,
      customer,
      "audio/webm",
      "audio/mp4",
      "sine=duration=0.5",
      "-c:a libopus -f webm",
      "aac",
    ],
  ];
  const photo = randomUUID(),
    video = randomUUID(),
    voice = randomUUID();
  for (const [index, [from, to, type, mime, source, options, codec]] of samples.entries()) {
    stage = "media " + codec;
    const m = [photo, video, voice][index];
    const bytes = execFileSync(
      "/usr/bin/ffmpeg",
      ["-v", "error", "-f", "lavfi", "-i", source, ...options.split(" "), "pipe:1"],
      { env },
    );
    if (index === 0) {
      // Disposable stack only. Force the message insert to fail after Storage succeeds.
      const rejected = randomUUID();
      sql(
        `alter table public.messages add constraint synthetic_failure check (id <> '${rejected}')`,
      );
      assert.equal((await media(from, rejected, type, bytes)).status, 503);
      assert.equal(sql("select count(*) from bm_chat.uploads"), "0");
      assert.equal(sql("select count(*) from storage.objects where bucket_id='chat-private'"), "0");
      sql("alter table public.messages drop constraint synthetic_failure");
      await sleep(3600);
    }
    assert.equal((await media(from, m, type, bytes)).status, 201);
    const res = await media(to, m);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), mime);
    assert.equal(res.headers.get("cache-control"), "private, no-store");
    assert.equal(res.headers.get("cross-origin-resource-policy"), "same-origin");
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    const input = Buffer.from(await res.arrayBuffer());
    assert.ok(input.length > 0 && input.length <= 2097152);
    assert.equal(
      execFileSync(
        "/usr/bin/ffprobe",
        ["-v", "error", "-show_entries", "stream=codec_name", "-of", "csv=p=0", "pipe:0"],
        { input, env, encoding: "utf8" },
      ).trim(),
      codec,
    );
    assert.equal((await media(other, m)).status, 403);
    if (index === 0) {
      assert.equal((await media(other, randomUUID(), type, bytes)).status, 403);
      await sleep(3600);
      assert.equal((await media(from, m, type, bytes)).status, 201);
      assert.equal(sql("select count(*) from bm_chat.media"), "1");
    }
    console.log("PASS private", codec, "and cross-shop denial");
  }
  stage = "revocation and personal visibility";
  assert.equal((await media(staff, photo)).status, 200);
  sql(`update staff_access.members set tools='{}' where id='${member}'`);
  assert.equal(await success(workspace("messages")), null);
  await denied(act(staff, "state"), "P0001");
  assert.equal((await media(staff, photo)).status, 403);
  await success(act(owner, "hide", photo));
  assert.equal((await media(owner, photo)).status, 403);
  assert.equal((await media(customer, photo)).status, 200);
  await success(act(customer, "report", video));
  await success(act(owner, "unsend", video));
  stage = "private Storage permissions and byte recovery";
  await checkStorage(
    admin.storage,
    [client().storage, customer.db.storage, owner.db.storage, other.db.storage],
    sql,
  );
  assert.equal((await media(customer, video)).status, 403);
  await success(act(customer, "clear"));
  assert.ok((await success(act(customer, "clears"))).before[c]);
  assert.ok(!(await success(act(owner, "clears"))).before[c]);
  assert.equal((await media(customer, voice)).status, 403);
  assert.equal((await media(owner, voice)).status, 200);
  console.log("PASS retry, revocation, personal hide/clear and media unsend");
  apply("pending/chat-interactions.rollback.sql");
  apply("pending/chat-controls.rollback.sql");
  stage = "rollback";
  await denied(act(owner, "state"), "42501", "PGRST202");
  await denied(mediaRpc(admin), "42501", "PGRST202");
  assert.equal(sql("select count(*) from bm_chat.media"), "3");
  assert.deepEqual(await read(owner, legacy), [{ body: "Legacy" }]);
  await success(send(customer, "Legacy after rollback"));
  console.log("PASS rollback revokes new RPCs and preserves media and text conversations");
}

main().catch((error) => {
  // Never dump credentials, raw SQL, HTTP bodies, sessions or binaries.
  const code = String(error.cause ?? error.code ?? "");
  console.error(
    "Review failed at",
    stage,
    /^(?:PGRST\d+|[A-Z0-9]{5}|ERR_ASSERTION)$/.test(code) ? code : "",
  );
  process.exitCode = 1;
});
