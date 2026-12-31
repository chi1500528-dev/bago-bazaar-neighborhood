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

    // Exercise the real Staff send and audit path without unrelated POS tables.
    const access = fs.readFileSync("supabase/pending/staff-access.sql", "utf8");
    const workspace = fs.readFileSync("supabase/pending/staff-workspace.sql", "utf8");
    sql(`alter table staff_access.members add column id uuid default ${q(60)}, add column view_orders boolean default false;
        alter table shops add column slug text default 'fixture';
        create table orders(id uuid);create type public.order_status as enum ('pending');
        ${access.slice(access.indexOf("create table staff_access.events"), access.indexOf("alter table staff_access.events"))}
        ${access.slice(access.indexOf("create function staff_access.operate"), access.indexOf("end $func$;", access.indexOf("create function staff_access.operate")) + 11)}
        ${workspace.slice(workspace.indexOf("create function public.staff_workspace_v1"), workspace.indexOf("revoke all on function public.staff_workspace_v1"))}`);
    sql(fs.readFileSync("supabase/pending/chat-controls.sql", "utf8"));
    sql(fs.readFileSync("supabase/pending/chat-interactions.sql", "utf8"));
    sql(fs.readFileSync("supabase/pending/chat-receipts.sql", "utf8"));
    const receipts = (actor, op, ids, thread = 20, viewer = actor) =>
      JSON.parse(
        sql(
          `set role authenticated;set test.uid='${i(actor)}';select chat_receipts_v1('${op}',${q(thread)},array[${ids.map((id) => (typeof id === "number" ? q(id) : "'" + id + "'")).join(",")}]::uuid[],${q(viewer)});`,
        ),
      );
    const context = (a, op, m = 30, target = 30, thread = 20) =>
      JSON.parse(
        sql(
          `set role authenticated;set test.uid='${i(a)}';select chat_context_v1('${op}',${q(thread)},${q(m)},array[${q(m)}::uuid],${q(target)},'quoted');`,
        ),
      );
    const gate = (a, m = 99) =>
      JSON.parse(
        sql(`set role service_role;select chat_transfer_v1(${q(a)},${q(20)},${q(m)},'check');`),
      );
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

    const staffReply = () =>
      JSON.parse(
        sql(
          `set role authenticated;set test.uid='${i(3)}';select chat_context_v1('reply',${q(20)},${q(61)},target=>${q(30)},txt=>'Shop reply',member_id=>${q(60)},slug=>'fixture');`,
        ),
      );
    const first = staffReply();
    check.equal(first.id, staffReply().id);
    check.equal(first.sender_id, i(3));
    check.equal(sql("select count(*) from staff_access.events"), "1");
    check.equal(gate(1).reason, "paused");
    deny(() => gate(4));
    context(3, "pin");
    check.equal(context(1, "state").pin.text, "updated");
    deny(() => context(4, "pin"));
    deny(() => context(5, "pin", 30, 30, 21));
    deny(() => context(5, "reply", 52, 30, 21));
    check.equal(context(2, "reply", 51).id, i(51));
    check.equal(context(2, "reply", 51).id, i(51));
    check.equal(context(3, "state", 51).quotes[i(51)].text, "updated");
    // A separate, immutable receipt per message. No reader identity, inbox writes or same-side acknowledgements.
    const inbox = () =>
      sql("select customer_last_read,shop_last_read from conversations order by id");
    const baseline = inbox();
    const batch = [30, 51, first.id];
    deny(() =>
      sql(
        "set role anon; select chat_receipts_v1('state'," +
          q(20) +
          ",array[]::uuid[]," +
          q(1) +
          ")",
      ),
    );
    deny(() => sql("set role authenticated; select * from bm_chat.seen"));
    deny(() => receipts(3, "seen", batch, 21));
    deny(() => receipts(1, "seen", batch, 20, 2));
    deny(() => receipts(4, "state", batch));
    receipts(5, "seen", batch, 21);
    receipts(1, "seen", [30]);
    check.deepEqual(receipts(1, "state", batch).read_ids, []);
    receipts(3, "seen", batch);
    receipts(3, "seen", batch);
    check.deepEqual(receipts(1, "state", batch).read_ids, [i(30)]);
    check.deepEqual(receipts(2, "state", batch).read_ids, []);
    receipts(2, "seen", batch);
    check.deepEqual(receipts(3, "state", batch).read_ids, []);
    receipts(1, "seen", [51, first.id]);
    check.deepEqual(receipts(2, "state", batch).read_ids, [i(51)]);
    check.deepEqual(receipts(3, "state", batch).read_ids, [first.id]);
    check.equal(inbox(), baseline);
    check.equal(sql("select count(*) from bm_chat.seen"), "3");
    context(1, "unpin");
    check.equal(context(3, "state").pin, null);
    context(1, "pin");
    act(2, "report");
    act(2, "hide");
    check.equal(context(2, "state", 51).quotes[i(51)], null);
    check.equal(context(2, "state").pin, null);
    act(2, "hide", 51);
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
    check.equal(gate(1).reason, "capacity");
    check.equal(context(1, "reply", 78).id, i(78));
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
      check.equal(gate(1).reason, "daily");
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
      check.equal(
        sql(
          `set role service_role;select chat_transfer_v1(${q(a)},${q(20)},${q(m)},'commit',token=>'${ticket}',target=>${q(77)})`,
        ),
        "true",
      );
      check.equal(context(1, "state", m).quotes[i(m)].id, i(77));
      check.ok(reserve(a, m).committed);
      check.equal(JSON.parse(media(a, "abort", m, "service_role", ticket)), "committed");
      check.equal(JSON.parse(media(a, "read", m)).key, "v1/" + ticket);
    };
    check.ok(gate(3).available);
    fixture(3, 31);
    check.ok(gate(3, 31).committed);
    receipts(2, "seen", [31]);
    check.deepEqual(receipts(3, "state", [31]).read_ids, []);
    receipts(1, "seen", [31]);
    check.deepEqual(receipts(3, "state", [31]).read_ids, [i(31)]);
    check.equal(sql("set role authenticated;select count(*) from storage.objects"), "1");
    deny(() =>
      sql("set role authenticated;insert into storage.objects values('chat-private','bad','{}')"),
    );
    deny(() => media(4, "read"));
    const pending = reserve(3, 99).ticket;
    sql("update staff_access.members set active=false");
    deny(() => receipts(3, "seen", [30]));
    deny(() => receipts(3, "state", [31]));
    deny(() => commit(3, 99, pending));
    release(3, 99, pending);
    deny(() => media(3, "read"));
    deny(() => act(3, "state"));
    deny(() => context(3, "pin"));
    deny(() => gate(3));
    deny(staffReply);
    deny(() => context(3, "state"));
    act(1, "unsend");
    check.deepEqual(receipts(1, "state", [30]).read_ids, []);
    check.equal(context(1, "state", 51).quotes[i(51)], null);
    check.equal(context(1, "state").pin, null);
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
    deny(() => receipts(3, "state", [31]));
    deny(() => receipts(3, "seen", [30]));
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
    receipts(1, "seen", [32, 33]);
    check.deepEqual(receipts(2, "state", [32, 33]).read_ids, []);
    sql(fs.readFileSync("supabase/pending/chat-receipts.rollback.sql", "utf8"));
    deny(() => receipts(1, "state", batch));
    check.ok(context(2, "state", 32));
    check.equal(sql("select count(*) from bm_chat.seen"), "4");
    console.log(
      "PASS receipts: Customer / owner / Staff, media, same-side denial, scope, revocation, no identity spoof, visibility, unread isolation, retry and rollback",
    );
    sql(fs.readFileSync("supabase/pending/chat-interactions.rollback.sql", "utf8"));
    deny(() => gate(1));
    deny(() => context(2, "state"));
    check.ok(Number(sql("select count(*) from bm_chat.replies")) >= 2);
    console.log("PASS attachment preflight, Reply, Pin, hidden/unsent, independent rollback");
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
