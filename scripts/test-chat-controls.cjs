const fs = require("node:fs"),
  os = require("node:os"),
  cp = require("node:child_process"),
  path = require("node:path");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "st-msg-")),
  env = {
    ...process.env,
    PGHOST: "127.0.0.1",
    PGPORT: "55693",
    PGUSER: "postgres",
    PGDATABASE: "postgres",
    PGPASSWORD: require("crypto").randomUUID(),
  };
const call = (name, args, input) =>
  cp.execFileSync(name + ".exe", args, {
    env,
    input,
    encoding: "utf8",
    stdio: name === "pg_ctl" ? "ignore" : ["pipe", "pipe", "pipe"],
  });
const sql = (q) => call("psql", ["-XAtq", "-v", "ON_ERROR_STOP=1"], q).trim();
let up = false;
try {
  fs.writeFileSync(dir + "/pw", env.PGPASSWORD);
  call("initdb", [
    "-U",
    "postgres",
    "-D",
    dir + "/pg",
    "--auth=scram-sha-256",
    "--pwfile=" + dir + "/pw",
    "-E",
    "UTF8",
    "--no-locale",
  ]);
  call("pg_ctl", [
    "-D",
    dir + "/pg",
    "-o",
    "-h 127.0.0.1 -p 55693",
    "-l",
    dir + "/log",
    "-w",
    "start",
  ]);
  up = true;
  const i = (n) => "00000000-0000-4000-b000-" + String(n).padStart(12, "0"),
    q = (n) => "'" + i(n) + "'";
  sql(`create role anon;create role authenticated;create role service_role;
create schema auth;create schema staff_access;
create table auth.users(id uuid primary key,email_confirmed_at timestamptz default now(),deleted_at timestamptz,banned_until timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select current_setting('test.uid',true)::uuid $$;
create table public.shops(id uuid primary key,owner_id uuid,status text default 'approved',is_active boolean default true);
create table public.products(id uuid primary key);
create table staff_access.members(account_id uuid,shop_id uuid,owner_id uuid,active boolean default true,tools text[] default '{chat}');
create function public.shop_is_public(uuid) returns boolean language sql as $$select true$$;
create function public.is_shop_owner(uuid) returns boolean language sql as $$select exists(select from shops where id=$1 and owner_id=auth.uid())$$;
insert into auth.users(id) values ${[1, 2, 3, 4, 5].map((x) => "(" + q(x) + ")")};
insert into shops(id,owner_id) values(${q(10)},${q(2)}),(${q(11)},${q(4)});
insert into staff_access.members(account_id,shop_id,owner_id) values(${q(3)},${q(10)},${q(2)});`);
  const pathSQL = "supabase/migrations/";
  sql(
    fs.readFileSync(
      pathSQL + fs.readdirSync(pathSQL).find((f) => f.startsWith("20261108103220")),
      "utf8",
    ),
  );

  sql(`insert into conversations(id,shop_id,customer_id) values(${q(20)},${q(10)},${q(1)}),(${q(21)},${q(11)},${q(5)});
insert into messages(id,sender_id,conversation_id,body) values(${q(30)},${q(1)},${q(20)},'hello')`);
  sql(fs.readFileSync("supabase/pending/chat-controls.sql", "utf8"));
  const act = (a, op, m = 30, c = 20) =>
    sql(
      `set role authenticated;set test.uid='${i(a)}';select chat_action_v1('${op}',${q(c)},${q(m)},'updated',array[${q(m)}::uuid]);`,
    );
  function deny(fn) {
    try {
      fn();
    } catch (e) {
      if (/unavailable|permission denied|violates/.test(e.stderr)) return;
      throw e;
    }
    throw Error("unexpected grant");
  }
  const check = require("node:assert/strict");
  check.equal(sql("select body from messages where id=" + q(30)), "hello");
  check.equal(Object.keys(JSON.parse(act(1, "state")).items).length, 0);
  act(1, "edit");
  check.equal(JSON.parse(act(3, "state")).items[i(30)].body, "updated");
  deny(() => act(2, "edit"));
  deny(() => act(3, "unsend"));
  deny(() => act(3, "state", 30, 21));
  act(2, "report");
  act(2, "hide");
  check.ok(JSON.parse(act(2, "clears")).masked[i(20)]);
  check.equal(JSON.parse(act(2, "state")).items[i(30)].hidden, true);
  check.equal(JSON.parse(act(1, "state")).items[i(30)].hidden, false);
  const media = (a, op, m = 31, role = "service_role") =>
    sql(
      `set role ${role};select chat_media_v1(${q(a)},${q(20)},${q(m)},'${op}','image/jpeg','YWJj','fixture');`,
    );
  deny(() => media(1, "write", 31, "authenticated"));
  media(3, "write");
  media(3, "write");
  check.equal(sql("select count(*) from bm_chat.media"), "1");
  check.equal(JSON.parse(media(1, "read")).data, "YWJj");
  deny(() => media(4, "read"));
  sql("update staff_access.members set active=false");
  deny(() => media(3, "read"));
  deny(() => act(3, "state"));
  act(1, "unsend");
  check.equal(sql("select body from messages where id=" + q(30)), "[Removed]");
  sql("update messages set created_at=now()-interval '16 min' where id=" + q(31));
  sql("update staff_access.members set active=true");
  deny(() => act(3, "unsend", 31));
  deny(() => act(3, "edit", 31));
  act(1, "block");
  deny(() => media(2, "write", 32));
  act(1, "unblock");
  media(2, "write", 32);
  sql("update staff_access.members set tools='{}'");
  deny(() => media(3, "read"));
  let expected = 2;
  const ff = process.env.CHAT_FFMPEG;
  if (ff) {
    for (const [mid, mime, src, codec, format] of [
      [33, "image/jpeg", "color=green:s=96x96", "mjpeg", "image2pipe"],
      [34, "video/mp4", "color=blue:s=96x96", "libx264", "mp4"],
      [35, "audio/mp4", "anullsrc=r=24000:cl=mono", "aac", "mp4"],
    ]) {
      const file = cp.execFileSync(ff, [
        "-v",
        "error",
        "-f",
        "lavfi",
        "-i",
        src,
        "-t",
        "0.2",
        "-codec",
        codec,
        ...(format === "mp4" ? ["-movflags", "frag_keyframe+empty_moov"] : []),
        "-f",
        format,
        "pipe:1",
      ]);
      const write = () =>
        sql(
          `set role service_role;select chat_media_v1(${q(1)},${q(20)},${q(mid)},'write','${mime}','${file.toString("base64")}','fixture');`,
        );
      write();
      write();
      expected++;
      const returned = JSON.parse(media(2, "read", mid));
      check.equal(returned.type, mime);
      check.deepEqual(Buffer.from(returned.data, "base64"), file);
      deny(() => media(4, "read", mid));
      deny(() => media(2, "read", mid, "anon"));
      deny(() => media(3, "read", mid));
      act(2, "hide", mid);
      check.equal(media(2, "read", mid), "");
      check.ok(media(1, "read", mid));
      act(1, "unsend", mid);
      check.equal(media(1, "read", mid), "");
      check.equal(sql("select body from messages where id=" + q(mid)), "[Removed]");
    }
    console.log("PASS generated JPEG, MP4, AAC, private reads, retry and removal");
  }
  act(1, "clear");
  check.ok(JSON.parse(act(1, "clears")).before[i(20)]);
  check.ok(!JSON.parse(act(2, "clears")).before[i(20)]);
  check.equal(media(1, "read", 32), "");
  check.ok(media(2, "read", 32));
  sql(fs.readFileSync("supabase/pending/chat-controls.rollback.sql", "utf8"));
  deny(() => act(2, "state"));
  deny(() => media(2, "read", 32));
  check.equal(sql("select count(*) from bm_chat.media"), String(expected));
  console.log(
    "PASS rollback preserves attachments and denies RPCs, isolated chat actions, roles, cross-shop, revocation, time window, media permissions, retry, block, personal clear",
  );
} catch (e) {
  console.error(e.stderr?.toString() || e.message);
  process.exitCode = 1;
} finally {
  if (up) call("pg_ctl", ["-D", dir + "/pg", "-m", "fast", "-w", "stop"]);
  fs.rmSync(dir, { recursive: true, force: true });
}
