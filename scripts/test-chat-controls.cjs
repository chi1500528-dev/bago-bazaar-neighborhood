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
async function review() {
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
create schema storage;
create table storage.buckets(id text primary key, public boolean, file_size_limit bigint);
create table storage.objects(bucket_id text, name text, metadata jsonb, user_metadata jsonb);
insert into storage.buckets values('chat-private',false,2097152);
alter table storage.objects enable row level security;
grant usage on schema storage to authenticated,anon;
grant all on storage.objects to authenticated,anon;
create policy unrelated on storage.objects for all using(true) with check(true);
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
    const request = (a, mid, bytes, thread = 20) =>
      `select chat_media_v1(${q(a)},${q(thread)},${q(mid)},'reserve','image/jpeg',${bytes},repeat('b',64),repeat('a',64))`;
    const media = (a, op, m = 31, role = "service_role", token = null) =>
      sql(
        `set role ${role};select chat_media_v1(${q(a)},${q(20)},${q(m)},'${op}',token=>${token ? "'" + token + "'" : "null"});`,
      );
    const reserve = (a, m, n = 200) => JSON.parse(sql("set role service_role;" + request(a, m, n)));
    deny(() => media(1, "check", 31, "authenticated"));
    deny(() => media(1, "check", 31, "anon"));
    check.equal(reserve(1, 31).limited, true);
    sql("update bm_chat.capacity set budget=200, reviewed_at=now()");
    // Independent database sessions competing for the last available slot.
    const race = (a, m, c) =>
      new Promise((resolve, reject) => {
        const child = cp.execFile(
          "psql.exe",
          ["-XAtqw", "-v", "ON_ERROR_STOP=1"],
          { env },
          (err, out) => (err ? reject(err) : resolve(JSON.parse(out.trim()))),
        );
        child.stdin.end(
          "begin;set role service_role;" + request(a, m, 200, c) + ";select pg_sleep(0.25);commit;",
        );
      });
    const result = await Promise.all([race(1, 80, 20), race(5, 81, 21)]);
    check.equal(result.filter((x) => x.ticket).length, 1);
    check.equal(result.filter((x) => x.limited).length, 1);
    check.equal(sql("select sum(bytes) from bm_chat.uploads"), "200");
    sql(
      `insert into messages(id,sender_id,conversation_id,body) values(${q(77)},${q(1)},${q(20)},'text at capacity')`,
    );
    const release = (a, m, t, c = 20) =>
      sql(`set role service_role;
    select chat_media_v1(${q(a)},${q(c)},${q(m)},'abort',token=>'${t}');
    select chat_media_v1(${q(a)},${q(c)},${q(m)},'released',token=>'${t}');`);
    if (result[0].ticket) release(1, 80, result[0].ticket);
    else release(5, 81, result[1].ticket, 21);
    sql("update bm_chat.capacity set reviewed_at=now()-interval '8 days'");
    check.equal(reserve(1, 31).limited, true);
    sql(
      "update bm_chat.capacity set reviewed_at=now(), budget=134217728,other_project_bytes=699999999",
    );
    check.equal(reserve(1, 31).limited, true);
    sql(
      "update bm_chat.capacity set other_project_bytes=0;insert into storage.objects values('media','other','{}')",
    );
    check.equal(reserve(1, 31).limited, true);
    sql("update storage.objects set metadata='{\"size\":5}'");
    for (const [max, size] of [
      [6, 2097152],
      [30, 1],
    ]) {
      const tokens = Array.from({ length: max }, (_, k) => reserve(1, 100 + k, size).ticket);
      check.ok(tokens.every(Boolean));
      check.equal(reserve(1, 200, 1).limited, true);
      tokens.forEach((t, k) => release(1, 100 + k, t));
    }
    console.log(
      "PASS concurrent cross-shop budget, text at capacity, external reserve, stale and unknown usage, rolling byte and count limits",
    );
    const commit = (a, m, t) => media(a, "commit", m, "service_role", t);
    const fixture = (a, m) => {
      const { ticket } = reserve(a, m);
      check.ok(ticket);
      deny(() => commit(a, m, ticket));
      sql(
        `insert into storage.objects values('chat-private','v1/${ticket}','{"size":200,"mimetype":"image/jpeg"}','{"attempt":"${ticket}"}')`,
      );
      check.equal(commit(a, m, ticket), "true");
      check.ok(reserve(a, m).committed);
      check.equal(JSON.parse(media(a, "abort", m, "service_role", ticket)), "committed");
      check.equal(JSON.parse(media(a, "read", m)).key, "v1/" + ticket);
    };
    fixture(3, 31);
    check.equal(sql("set role authenticated;select count(*) from storage.objects"), "1");
    deny(() =>
      sql("set role authenticated;insert into storage.objects values('chat-private','bad','{}')"),
    );
    deny(() => media(4, "read"));
    const pending = reserve(3, 99).ticket;
    sql("update staff_access.members set active=false");
    deny(() => commit(3, 99, pending));
    release(3, 99, pending);
    deny(() => media(3, "read"));
    deny(() => act(3, "state"));
    act(1, "unsend");
    check.equal(sql("select body from messages where id=" + q(30)), "[Removed]");
    sql("update messages set created_at=now()-interval '16 min' where id=" + q(31));
    sql("update staff_access.members set active=true");
    deny(() => act(3, "unsend", 31));
    deny(() => act(3, "edit", 31));
    act(1, "block");
    deny(() => reserve(2, 32));
    act(1, "unblock");
    fixture(2, 32);
    sql("update staff_access.members set tools='{}'");
    deny(() => media(3, "read"));
    fixture(2, 33);
    act(1, "report", 33);
    act(2, "unsend", 33);
    check.equal(media(1, "read", 33), "");
    check.equal(sql("select count(*) from bm_chat.reports join bm_chat.media using(mid)"), "1");
    const expected = 3;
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
}
review();
