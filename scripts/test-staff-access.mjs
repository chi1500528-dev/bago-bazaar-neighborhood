import { execFileSync as exec, spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { createClient } from "@supabase/supabase-js";
import { readdirSync } from "node:fs";
import {
  readFileSync as read,
  writeFileSync as write,
  unlinkSync as unlink,
  mkdtempSync,
  rmSync,
} from "node:fs";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import assert from "node:assert/strict";
// Disposable integration test. Never use a configured Supabase project or existing PostgreSQL data directory.
const repo = process.cwd();
if (process.platform !== "win32" || !process.env.STAFF_TEST_TOOLS)
  throw Error("See docs/staff-management.md for local test tools");
const tools = resolve(process.env.STAFF_TEST_TOOLS);
const net = await import("node:net");
for (let port = 57781; port <= 57784; port++) {
  const probe = net.createServer();
  await new Promise((ok, fail) => probe.once("error", fail).listen(port, "127.0.0.1", ok));
  await new Promise((ok) => probe.close(ok));
}
const rand = () => randomBytes(24).toString("hex"),
  pass = rand(),
  secret = rand(),
  root = "http://127.0.0.1:57783",
  dbdir = mkdtempSync(resolve(tmpdir(), "bm-account-test-")),
  u = (r) => "postgres://" + r + ":" + pass + "@127.0.0.1:57781/postgres";
const env = {
  PATH: process.env.PATH,
  SystemRoot: process.env.SystemRoot,
  TEMP: dbdir,
  TMP: dbdir,
  PGHOST: "127.0.0.1",
  PGPORT: "57781",
  PGDATABASE: "postgres",
  PGUSER: "postgres",
  PGPASSWORD: pass,
  PGSSLMODE: "require",
};
const run = (cmd, args, input) =>
  exec(cmd + ".exe", args, {
    env,
    windowsHide: true,
    input,
    stdio: cmd === "pg_ctl" ? "ignore" : ["pipe", "pipe", "pipe"],
    encoding: "utf8",
  });
const sql = (q) => run("psql", ["-X", "-qAt", "-v", "ON_ERROR_STOP=1"], q).trim();
let stage = "init",
  children = [],
  up = false,
  proxy;
const start = async (cmd, opts, url) => {
  const proc = spawn(resolve(tools, cmd + ".exe"), [], {
    cwd: dbdir,
    env: { ...env, ...opts },
    windowsHide: true,
    stdio: "ignore",
  });
  children.push(proc);
  for (let i = 0; i < 90; i++) {
    if (proc.exitCode != null) break;
    try {
      if ((await fetch(url)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 140));
  }
  throw Error("Local service unavailable");
};
try {
  write(dbdir + "/pw", pass + "\n");
  run("initdb", [
    "-D",
    dbdir + "/pg",
    "--locale=C",
    "-E",
    "UTF8",
    "-U",
    "postgres",
    "--auth=scram-sha-256",
    "--pwfile=" + dbdir + "/pw",
  ]);
  unlink(dbdir + "/pw");
  write(
    dbdir + "/pg/postgresql.conf",
    "\nlisten_addresses='127.0.0.1'\nport=57781\nssl=on\nssl_cert_file='" +
      resolve(tools, "cert.pem").replaceAll("\\", "/") +
      "'\nssl_key_file='" +
      resolve(tools, "key.pem").replaceAll("\\", "/") +
      "'\nlog_min_error_statement=panic\nlog_parameter_max_length_on_error=0\n",
  );
  stage = "postgres";
  run("pg_ctl", ["-D", dbdir + "/pg", "-l", dbdir + "/pg.log", "-w", "start"]);
  up = true;
  sql(`create role anon;create role authenticated;create role service_role;create role authenticator login noinherit password '${pass}';grant anon,authenticated to authenticator;
create role supabase_auth_admin login password '${pass}';create schema auth authorization supabase_auth_admin;grant create on database postgres to supabase_auth_admin;alter user supabase_auth_admin set search_path=auth;`);
  stage = "Auth startup";
  await start(
    "auth",
    {
      GOTRUE_DB_DRIVER: "postgres",
      DB_NAMESPACE: "auth",
      DATABASE_URL: u("supabase_auth_admin") + "?sslmode=require",
      GOTRUE_DB_DATABASE_URL: u("supabase_auth_admin") + "?sslmode=require",
      GOTRUE_SITE_URL: root,
      API_EXTERNAL_URL: root + "/auth/v1",
      GOTRUE_API_HOST: "127.0.0.1",
      PORT: "57782",
      GOTRUE_API_PORT: "57782",
      GOTRUE_MAILER_AUTOCONFIRM: "true",
      GOTRUE_JWT_AUD: "authenticated",
      GOTRUE_JWT_SECRET: secret,
      GOTRUE_JWT_DEFAULT_GROUP_NAME: "authenticated",
      GOTRUE_DISABLE_SIGNUP: "false",
      GOTRUE_RATE_LIMIT_EMAIL_SENT: "100",
      GOTRUE_LOG_LEVEL: "error",
    },
    "http://127.0.0.1:57782/health",
  );
  console.log("PASS local PostgreSQL TLS + Supabase Auth health");
  stage = "schema";
  const content = (f) => read(repo + "/" + f, "utf8");
  // Minimal application schema through the order policies, excluding storage and Realtime.
  const first = readdirSync(repo + "/supabase/migrations").find((n) =>
    n.startsWith("20261017025124"),
  );
  sql(
    `create or replace function auth.uid() returns uuid stable language sql as $$select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid$$;
grant usage on schema auth to anon,authenticated;` +
      content("supabase/migrations/" + first).split("alter publication supabase_realtime")[0],
  );
  sql("grant execute on all functions in schema public to authenticated;");
  sql(content("supabase/migrations/20261017025839_9e300751-1661-4cc4-920f-b192ea8fa91a.sql"));
  sql(
    content("supabase/migrations/20261117170728_869a07b5-646a-4016-8ae5-6621c06c7b4f.sql").split(
      "alter table public.product_imports",
    )[0],
  );
  sql(
    "grant select on public.user_roles, public.shops, public.orders to authenticated; grant select on public.shops to anon",
  );
  for (const prefix of [
    "20261108103220",
    "20261117163758",
    "20261118042105",
    "20261119140002",
    "20261119142826",
  ]) {
    stage = "schema " + prefix;
    sql(
      content(
        "supabase/migrations/" +
          readdirSync(repo + "/supabase/migrations").find((f) => f.startsWith(prefix)),
      ),
    );
  }
  stage = "migration";
  sql(content("supabase/pending/staff-access.sql"));
  sql(
    "grant select on profiles to authenticated;grant select on categories, products,townships to authenticated, anon",
  );
  stage = "PostgREST";
  await start(
    "postgrest",
    {
      PGRST_DB_URI: u("authenticator") + "?sslmode=require",
      PGRST_DB_SCHEMAS: "public",
      PGRST_DB_ANON_ROLE: "anon",
      PGRST_JWT_SECRET: secret,
      PGRST_SERVER_HOST: "127.0.0.1",
      PGRST_SERVER_PORT: "57784",
    },
    "http://127.0.0.1:57784/",
  );
  proxy = createServer(async (r, s) => {
    try {
      const a = r.url.startsWith("/auth/v1/"),
        path = r.url.replace(/^\/(auth|rest)\/v1/, "");
      if (!path.startsWith("/")) throw Error();
      const headers = new Headers({ connection: "close" });
      for (const k of ["authorization", "content-type", "accept", "prefer"])
        if (r.headers[k]) headers.set(k, r.headers[k]);
      if (headers.get("authorization") === "Bearer " + key) headers.delete("authorization");
      const b = await fetch("http://127.0.0.1:" + (a ? 57782 : 57784) + path, {
        method: r.method,
        headers,
        body: !["GET", "HEAD"].includes(r.method) ? r : undefined,
        duplex: "half",
        redirect: "manual",
      });
      s.writeHead(b.status, {
        "content-type": b.headers.get("content-type") || "application/json",
      });
      s.end(Buffer.from(await b.arrayBuffer()));
    } catch {
      s.writeHead(502);
      s.end();
    }
  });
  proxy.keepAliveTimeout = 120000;
  await new Promise((r) => proxy.listen(57783, "127.0.0.1", r));
  const key = "sb_publishable_" + rand(),
    client = () =>
      createClient(root, key, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
  const profiles = [];
  for (let i = 0; i < 4; i++) {
    stage = "auth signup " + i;
    const credentials = { email: "isolated-" + i + "@gmail.com", password: rand() },
      c = client();
    const { data, error } = await c.auth.signUp(credentials);
    if (error) throw error;
    profiles.push({ id: data.user.id, credentials });
  }
  stage = "seed";
  const [customer, oa, ob, admin] = profiles,
    A = "shwe-bago",
    B = "family-store";
  sql(`insert into user_roles(user_id,role) values ('${admin.id}','admin');
insert into shops(name,slug,owner_id)values('Shwe Bago Mart','${A}','${oa.id}'),('Bago Family Store','${B}','${ob.id}');
set request.jwt.claim.sub='${admin.id}'; update shops set status='approved';
insert into orders(customer_id,shop_id,delivery_method,recipient_name,phone,subtotal,total,idempotency_key)
select '${customer.id}',id,'pickup','Fixture','0',100,100,slug from shops;
insert into order_items(order_id,name,unit_price,quantity,line_total)select id,'Test item',100,1,100 from orders;`);
  const shopA = sql("select id from shops where slug='" + A + "'"),
    shopB = sql("select id from shops where slug='" + B + "'");
  const verify = async (label) => {
    for (const [i, person] of profiles.entries()) {
      stage = "verify " + label + " role " + i;
      const c = client(),
        { data, error } = await c.auth.signInWithPassword(person.credentials);
      assert.ifError(error);
      assert.equal(data.user.id, person.id);
      const refreshed = await c.auth.refreshSession();
      assert.ifError(refreshed.error);
      assert.equal(refreshed.data.user.id, person.id);
      const token = refreshed.data.session.access_token;
      const r = await c
        .from("user_roles")
        .select("role")
        .eq("user_id", person.id)
        .setHeader("Authorization", "Bearer " + token);
      assert.ifError(r.error);
      assert.deepEqual(
        r.data.map((x) => x.role).sort(),
        [["customer"], ["customer", "merchant"], ["customer", "merchant"], ["admin", "customer"]][
          i
        ],
      );
      const orders = c.from("orders").select("shop_id");
      const o = await (label === "rollback" && process.argv.includes("--guest")
        ? orders.eq("recipient_name", "Fixture")
        : orders);
      assert.ifError(o.error);
      const bOrders =
        label === "rollback" &&
        (process.argv.includes("--reports") || process.argv.includes("--guest"))
          ? [shopB, shopB, shopB, shopB]
          : [shopB];
      assert.deepEqual(
        o.data.map((x) => x.shop_id).sort(),
        i === 1 ? [shopA] : i === 2 ? bOrders : [shopA, ...bOrders].sort(),
      );
      person.token = token;
      person.c = c;
    }
    console.log(
      "PASS " +
        label +
        " customer, two owners and admin password login, refresh, role reads and order RLS",
    );
  };

  await verify("baseline");
  const rpc = async (person, action, args = {}) => {
    const r = await person.c.rpc("staff_access_v1", { action, args });
    assert.ifError(r.error);
    return r.data;
  };
  const add = (person, shop, email, value = false) =>
    rpc(person, "add", { shop, email, name: "Ma Thiri", value });
  const spaces = (p) => rpc(p, "workspaces");
  const readOrders = (p, slug) => rpc(p, "orders", { slug });
  const control = (p, shop, id, action, value) => rpc(p, action, { shop, id, value });
  const email = customer.credentials.email;
  stage = "access checks";
  assert.ok((await client().rpc("staff_access_v1", { action: "workspaces", args: {} })).error);
  for (const user of [customer, admin, ob]) {
    assert.equal(await add(user, shopA, email), null);
    assert.equal(await rpc(user, "list", { shop: shopA }), null);
  }
  assert.equal(await add(oa, shopA, "wrong@example.org"), null);
  assert.deepEqual(await add(oa, shopA, "missing@gmail.com"), { setup: true });
  sql("update auth.users set email_confirmed_at=null where id='" + customer.id + "'");
  assert.deepEqual(await add(oa, shopA, email), { setup: true });
  assert.deepEqual(await rpc(oa, "list", { shop: shopA }), { members: [] });
  sql("update auth.users set email_confirmed_at=now() where id='" + customer.id + "'");
  const pair = await Promise.all([
    add(oa, shopA, email),
    add(oa, shopA, " " + email.toUpperCase() + " "),
  ]);
  assert.equal(pair.filter((x) => x.duplicate).length, 1);
  const [member] = pair.find((x) => x.members).members;
  assert.deepEqual(member, {
    id: member.id,
    name: "Ma Thiri",
    active: true,
    email,
    tools: [],
    orders: false,
  });
  assert.equal((await spaces(customer))[0].slug, A);
  assert.equal(await readOrders(customer, B), null);
  assert.deepEqual(await readOrders(customer, A), { orders: false });
  console.log(
    "PASS owner-only exact verified Gmail, no-match privacy, duplicate race, default deny",
  );
  stage = "shop isolation";
  // A second account has no independent customer or owner rights to the orders.
  const isolated = {
    c: client(),
    credentials: { email: "staff-only@gmail.com", password: rand() },
  };
  assert.ifError((await isolated.c.auth.signUp(isolated.credentials)).error);
  const second = (await add(oa, shopA, isolated.credentials.email, true)).members.find(
    (x) => x.email === isolated.credentials.email,
  );
  assert.ok(second.active);
  assert.deepEqual((await isolated.c.from("orders").select("id")).data, []);
  assert.deepEqual((await isolated.c.from("user_roles").select("role")).data, [
    { role: "customer" },
  ]);
  assert.equal(await readOrders(isolated, B), null);
  assert.equal((await readOrders(isolated, A)).rows.length, 1);
  assert.equal(await rpc(isolated, "orders", { slug: B, shop: shopA }), null);
  assert.equal(await rpc(isolated, "update", { slug: A }), null);
  for (const user of [ob, customer, admin, isolated]) {
    assert.equal(await control(user, shopA, member.id, "permission", true), null);
    assert.equal(await control(user, shopA, member.id, "enabled", false), null);
  }
  assert.equal(await control(ob, shopB, member.id, "permission", true), null);
  await control(oa, shopA, member.id, "permission", true);
  const b = (await add(ob, shopB, email, true)).members[0];
  assert.ok(b.active);
  assert.equal((await spaces(customer)).length, 2);
  for (const [slug, shop] of [
    [A, shopA],
    [B, shopB],
  ]) {
    const result = await readOrders(customer, slug);
    assert.equal(result.rows.length, 1);
    assert.equal(
      result.rows[0].order_no,
      Number(sql("select order_no from orders where shop_id='" + shop + "'")),
    );
  }
  await control(oa, shopA, member.id, "permission", false);
  assert.deepEqual(await readOrders(customer, A), { orders: false });
  assert.equal((await readOrders(customer, B)).rows.length, 1);
  await control(oa, shopA, member.id, "permission", true);
  await control(oa, shopA, member.id, "enabled", false);
  assert.equal(await readOrders(customer, A), null);
  assert.equal((await spaces(customer)).length, 1);
  assert.equal((await readOrders(customer, B)).rows.length, 1);
  assert.deepEqual(await add(oa, shopA, email, true), { duplicate: true });
  assert.equal(await readOrders(customer, A), null);
  await control(oa, shopA, member.id, "enabled", true);
  assert.equal((await readOrders(customer, A)).rows.length, 1);
  assert.equal((await customer.c.auth.getUser()).data.user.id, customer.id);
  console.log(
    "PASS read-only staff, two-shop isolation, live permission and membership revocation, re-enable",
  );
  stage = "scoped tools";
  const alloc = () => randomBytes(16).toString("hex");
  const worker = (await isolated.c.auth.getUser()).data.user.id;
  sql(
    "insert into products(shop_id,name,stock,price) select id,'Jasmine rice',40,2000 from shops; insert into conversations(shop_id,customer_id,customer_name) select id,'" +
      customer.id +
      "','Customer' from shops",
  );
  const idOf = (table, field, shop) =>
    sql("select " + field + " from " + table + " where shop_id='" + shop + "'");
  const product = idOf("products", "id", shopA),
    foreign = idOf("products", "id", shopB);
  const conversation = idOf("conversations", "id", shopA),
    foreignChat = idOf("conversations", "id", shopB);
  const day = sql("select (now() at time zone 'Asia/Yangon')::date");
  const call = (op, args = {}) => rpc(isolated, op, { slug: A, ...args });
  const grant = (tool, value) => rpc(oa, "permission", { shop: shopA, id: second.id, tool, value });
  await grant("orders", false);
  const sale = {
    items: [{ product_id: product, quantity: 2, price: 2000 }],
    payment: "cash",
    cash: 5000,
    total: 4000,
  };
  const actions = [
    [
      "pos",
      "pos",
      "sale",
      sale,
      { ...sale, items: [{ product_id: foreign, quantity: 2, price: 2000 }] },
    ],
    [
      "manage",
      "queue",
      "advance",
      { number: +idOf("orders", "order_no", shopA), expected: "pending", status: "confirmed" },
      { number: +idOf("orders", "order_no", shopB), expected: "pending", status: "confirmed" },
    ],
    [
      "products",
      "products",
      "edit",
      { id: product, name: "Rice", price: 2200, description: "Local crop" },
      { id: foreign },
    ],
    [
      "stock",
      "stock",
      "count",
      { id: product, expected: 38, quantity: 34, note: "Counted" },
      { id: foreign },
    ],
    [
      "chat",
      "chat",
      "reply",
      { id: conversation, body: "Available today" },
      { id: foreignChat, body: "Wrong shop" },
    ],
    ["reports", "reports", null, { day }, {}],
  ];
  for (const [tool, read, write, args, bad] of actions) {
    stage = tool;
    const key = alloc();
    assert.equal(await call(read, { day }), null);
    if (write) assert.equal(await call(write, { ...args, key }), null);
    await grant(tool, true);
    assert.deepEqual((await spaces(isolated))[0].tools, [tool]);
    for (const [other, op] of actions)
      if (other !== tool) assert.equal(await call(op, { day }), null);
    assert.deepEqual(await call("orders"), { orders: false });
    assert.equal(await call(read, { day, slug: B }), null);
    assert.equal(await call(read, { day, membership: b.id }), null);
    for (const deniedOp of [
      "delete",
      "refund",
      "void",
      "settings",
      "manageStaff",
      "update_order_status",
      "receive_stock",
    ])
      assert.equal(await call(deniedOp), null);
    const data = await call(read, { day });
    if (tool === "reports") {
      assert.deepEqual(data.pos, { total: 4000, count: 1 });
      assert.deepEqual(data.online, { total: 0, count: 0 });
    } else assert.equal(data.rows.length, 1);
    if (tool === "manage") {
      assert.deepEqual(Object.keys(data.rows[0]).sort(), ["delivery_method", "order_no", "status"]);
      assert.ok((await call(write, { ...args, status: "cancelled", key: alloc() })).conflict);
    }
    if (tool === "products") args.version = data.rows[0].version;
    if (tool === "stock")
      assert.ok((await call(write, { ...args, expected: 40, key: alloc() })).conflict);
    if (tool === "pos") {
      assert.ok((await call(write, { ...args, total: 3000, key: alloc() })).conflict);
      assert.ok(
        (await call(write, { ...args, items: [{ ...args.items[0], price: 1900 }], key: alloc() }))
          .conflict,
      );
    }
    if (write) {
      assert.equal(await call(write, { ...args, key, slug: B }), null);
      const denied = await call(write, { ...bad, key: alloc() });
      assert.ok(!denied || denied.conflict);
      const result = await call(write, { ...args, key });
      assert.ok(result?.ok || result?.sale_number);
      assert.deepEqual(await call(write, { ...args, key }), result);
      assert.ok((await call(write, { ...args, key, changed: true })).conflict);
    }
    if (tool === "chat") {
      assert.equal(await call("thread", { id: foreignChat }), null);
      assert.equal((await call("thread", { id: conversation })).rows[0].body, args.body);
    }
    await control(oa, shopA, second.id, "enabled", false);
    assert.equal(await call(read, { day }), null);
    if (write) assert.equal(await call(write, { ...args, key }), null);
    await control(oa, shopA, second.id, "enabled", true);
    await grant(tool, false);
    assert.equal(await call(read, { day }), null);
    if (write) assert.equal(await call(write, { ...args, key }), null);
    console.log("PASS", tool, "alone, denied, cross-shop, disable and revoke");
  }
  assert.equal(
    sql("select count(*) from staff_access.events where actor_id='" + worker + "'"),
    "5",
  );
  for (const [table, col, n] of [
    ["stock_movements", "created_by", 2],
    ["pos_sales", "created_by", 1],
    ["stock_adjustments", "created_by", 1],
    ["messages", "sender_id", 1],
    ["order_status_history", "changed_by", 1],
  ])
    assert.equal(+sql("select count(*) from " + table + " where " + col + "='" + worker + "'"), n);
  assert.equal(idOf("products", "stock", shopB), "40");
  assert.equal(idOf("products", "stock", shopA), "34");
  assert.equal(idOf("orders", "status", shopB), "pending");
  assert.equal(idOf("orders", "status", shopA), "confirmed");
  assert.equal(sql("select has_schema_privilege('authenticated','staff_access','USAGE')"), "f");
  for (const action of ["refund", "void", "delete", "settings", "staff", "invite"])
    assert.equal(await call(action), null);
  console.log("PASS actor attribution, audit, ledger, retries and denied owner actions");
  stage = "grant on add";
  const named = await rpc(ob, "add", {
    shop: shopB,
    email: isolated.credentials.email,
    name: "Staff B",
    tools: ["reports"],
  });
  const namedMember = named.members.find((x) => x.email === isolated.credentials.email);
  assert.deepEqual(namedMember.tools, ["reports"]);
  assert.equal(namedMember.orders, false);
  assert.deepEqual((await call("reports", { day, slug: B })).pos, { count: 0, total: 0 });
  assert.equal(await call("reports", { day, slug: A }), null);
  await control(oa, shopA, second.id, "enabled", false);
  assert.deepEqual((await call("reports", { day, slug: B })).pos, { count: 0, total: 0 });
  assert.equal(await call("pos", { slug: B }), null);
  await verify("after linking");
  stage = "privileges";
  for (const role of ["anon", "authenticated", "service_role"]) {
    assert.equal(sql("select has_schema_privilege('" + role + "','staff_access','USAGE')"), "f");
    assert.equal(
      sql(
        "select has_function_privilege('" +
          role +
          "','public.staff_access_v1(text,jsonb)','EXECUTE')",
      ),
      role === "authenticated" ? "t" : "f",
    );
    assert.equal(
      sql(
        "select count(*) from pg_proc where pronamespace='staff_access'::regnamespace and has_function_privilege('" +
          role +
          "',oid,'EXECUTE')",
      ),
      "0",
    );
    assert.equal(
      sql(
        "select count(*) from pg_class where relnamespace='staff_access'::regnamespace and relkind='r' and relrowsecurity and not has_table_privilege('" +
          role +
          "',oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')",
      ),
      "3",
    );
  }
  console.log("PASS private schema, RLS, table and function privileges");
  if (process.argv.includes("--reports") || process.argv.includes("--guest")) {
    stage = "report migration";
    sql(
      content(
        "supabase/migrations/" +
          readdirSync(repo + "/supabase/migrations").find((f) => f.startsWith("20261114101231")),
      )
        .split("ALTER TABLE public.products ADD COLUMN shop_category_id")[0]
        .split("GRANT SELECT")[0] +
        "alter table products add column if not exists shop_category_id uuid;",
    );
    sql(content("supabase/pending/reporting.sql"));
    stage = "latte";
    const latte = sql(
      "insert into products(shop_id,name,price,stock) values('" +
        shopB +
        "','Latte',5000,10) returning id",
    );
    sql(
      "insert into shop_categories(shop_id,name) values('" +
        shopB +
        "','Coffee'); update products set shop_category_id=(select id from shop_categories limit 1) where id='" +
        latte +
        "';insert into product_costs(product_id,shop_id,cost_price,updated_by)values('" +
        latte +
        "','" +
        shopB +
        "',2400,'" +
        ob.id +
        "')",
    );
    const report = (op, args) => {
      try {
        return JSON.parse(
          sql(
            "set request.jwt.claim.sub='" +
              ob.id +
              "';set role authenticated;select public.shop_reporting('" +
              shopB +
              "','" +
              op +
              "','" +
              JSON.stringify(args) +
              "')",
          ),
        );
      } catch (e) {
        console.error(String(e.stderr).split("\n")[0]);
        throw e;
      }
    };
    report("open", { cash: 50000 });
    const bill = {
      items: [{ product_id: latte, quantity: 1 }],
      payment: "cash",
      cash: 5670,
      expectedTotal: 5670,
      key: "latte-single",
      extras: { base: 5000, modifier: "Extra shot", amount: 1000, discount: 10, rate: 5 },
    };
    stage = "sale";
    assert.equal(report("sell", bill).total, 5670);
    assert.equal(report("sell", bill).replayed, true);
    stage = "reconcile";
    const range = { start: day, end: day };
    const result = report("read", range);
    assert.equal(result.sales.length, 1);
    const [r] = result.sales;
    assert.deepEqual(
      [
        r.net,
        r.tax,
        r.discount,
        r.paid,
        r.net - r.items[0].cost,
        r.items[0].category,
        r.actor,
        r.method,
        r.options.amount,
        r.items[0].qty,
      ],
      [5400, 270, 600, 5670, 3000, "Coffee", ob.id, "cash", 1000, 1],
    );
    report("close", { id: r.shift, cash: 55670 });
    assert.equal(report("read", range).shifts[0].expected, 55670);
    stage = "historical sales";
    sql(`update product_costs set cost_price=4000 where product_id='${latte}';
         update shop_categories set name='Drinks' where shop_id='${shopB}';`);
    const original = report("read", range).sales[0];
    assert.equal(original.items[0].cost, 2400);
    assert.equal(original.items[0].category, "Coffee");
    assert.equal(original.cashier, "Owner");
    const other = sql(
      `insert into products(shop_id,name,price,stock) values ('${shopB}','Tea',5000,5) returning id`,
    );
    report("sell", { ...bill, key: "tea-no-cost", items: [{ product_id: other, quantity: 1 }] });
    const tea = report("read", range).sales.find((s) => s.items[0].name === "Tea");
    assert.equal(tea.items[0].cost, null);
    assert.equal(tea.items[0].category, null);
    stage = "online completion";
    for (const status of ["completed", "pending", "cancelled"]) {
      sql(`with o as (insert into orders(customer_id,shop_id,delivery_method,recipient_name,phone,subtotal,total,idempotency_key,status)
        values ('${customer.id}','${shopB}','pickup','Fixture','0',5000,5000,'test-${status}','${status}') returning id)
        insert into order_items(order_id,product_id,name,unit_price,quantity,line_total)
        select id,'${latte}','${status}',5000,1,5000 from o`);
    }
    const online = report("read", range).online;
    assert.equal(online.length, 1);
    assert.equal(online[0].name, "completed");
    assert.equal(online[0].amount, 5000);
    assert.equal(online[0].category, "Drinks");
    console.log(
      "PASS historical costs and shop categories, unknown cost, completed-only online sales",
    );

    assert.throws(() =>
      sql(
        "set request.jwt.claim.sub='" +
          oa.id +
          "';set role authenticated;select public.shop_reporting('" +
          shopB +
          "','read','{}')",
      ),
    );
    stage = "Staff Reports permissions";
    sql(content("supabase/migrations/20261119070810_cc1e10af-eb9c-43ae-93cf-a52f813e6d1d.sql"));
    sql(content("supabase/pending/staff-reports.sql"));
    const readStaff = (actor = worker, slug = B, id = namedMember.id) =>
      sql(
        `set request.jwt.claim.sub='${actor}';set role authenticated;
      select public.staff_report_range_v1('${id}','${slug}','${day}','${day}')`,
      );
    const staffData = JSON.parse(readStaff());
    assert.equal(staffData.sales.length, 2);
    assert.equal(staffData.orders.length, 1);
    assert.equal(staffData.orders[0].items[0].amount, 5000);
    assert.equal(staffData.shifts[0].expected, 55670);
    const receipt = staffData.sales.find((x) => x.number === r.number);
    assert.equal(receipt.net, 5400);
    assert.equal(receipt.options.amount, 1000);
    assert.equal(receipt.items[0].category, "Coffee");
    assert.doesNotMatch(
      JSON.stringify(staffData),
      /cost|profit|export|csv|address|phone|email|recipient|customer|:2400[,}]|[a-f0-9]{8}-[a-f0-9]{4}-/i,
    );
    assert.equal(readStaff(worker, A), "");
    assert.equal(readStaff(worker, B, second.id), "");
    assert.equal(readStaff(customer.id), "");
    for (const fn of ["pos_report_range", "orders_report_range"]) {
      const query = `select public.${fn}('${shopB}','${day}','${day}')`;
      assert.throws(() =>
        sql(`set request.jwt.claim.sub='${worker}';set role authenticated;${query}`),
      );
      assert.ok(sql(`set request.jwt.claim.sub='${ob.id}';set role authenticated;${query}`));
    }
    assert.throws(() =>
      sql(
        `set request.jwt.claim.sub='${worker}';set role authenticated;select public.shop_reporting('${shopB}','read','${JSON.stringify(range)}')`,
      ),
    );
    assert.equal(
      sql(
        "select has_function_privilege('anon','public.staff_report_range_v1(uuid,text,date,date)','EXECUTE')",
      ),
      "f",
    );
    await control(ob, shopB, namedMember.id, "enabled", false);
    assert.equal(readStaff(), "");
    await control(ob, shopB, namedMember.id, "enabled", true);
    assert.ok(readStaff());
    await rpc(ob, "permission", { shop: shopB, id: namedMember.id, tool: "reports", value: false });
    assert.equal(readStaff(), "");
    stage = "staff workspace";
    {
      sql(content("supabase/pending/staff-workspace.sql"));
      for (const role of ["anon", "authenticated", "service_role"]) {
        assert.equal(
          sql(
            "select has_function_privilege('" +
              role +
              "','public.staff_workspace_v1(uuid,text,text,jsonb)','EXECUTE')",
          ),
          role === "authenticated" ? "t" : "f",
        );
        assert.equal(
          sql("select has_table_privilege('" + role + "','staff_access.inbox_state','SELECT')"),
          "f",
        );
      }
      await control(oa, shopA, second.id, "enabled", true);
      const work = (op, a = {}, slug = A) =>
        JSON.parse(
          sql(
            "set request.jwt.claim.sub='" +
              worker +
              "';set role authenticated;select public.staff_workspace_v1('" +
              second.id +
              "','" +
              slug +
              "','" +
              op +
              "','" +
              JSON.stringify(a) +
              "')",
          ) || "null",
        );
      await grant("pos", true);
      assert.equal(work("catalog", {}, B), null);
      assert.equal(work("catalog", { ids: [foreign] }).count, 0);
      for (const op of ["inventory", "orders", "inbox"]) assert.equal(work(op), null);
      const item = work("catalog").rows.find((x) => x.id === product);
      assert.ok(item && !("cost" in item));
      const base = item.sale_price ?? item.price;
      const ticket = {
        items: [{ product_id: product, quantity: 1, price: base }],
        payment: "cash",
        cash: 10000,
        expectedTotal: base,
        key: crypto.randomUUID(),
      };
      const extra = {
        ...ticket,
        extras: { base, modifier: "Extra", amount: 100, discount: 10, rate: 5 },
        expectedTotal: Math.round((base + 100) * 0.9 * 1.05),
      };
      assert.throws(() => work("checkout", extra));
      assert.equal(work("checkout", ticket).total, base);
      await grant("adjust", true);
      extra.key = crypto.randomUUID();
      assert.throws(() => work("checkout", { ...extra, expectedTotal: base }));
      assert.throws(() =>
        work("checkout", {
          ...ticket,
          key: crypto.randomUUID(),
          items: [{ ...ticket.items[0], product_id: foreign }],
        }),
      );
      const receipt = work("checkout", extra);
      assert.equal(receipt.total, extra.expectedTotal);
      assert.equal(receipt.change_due, 10000 - extra.expectedTotal);
      assert.equal(
        sql(
          "select p.created_by='" +
            worker +
            "' and t.discount=" +
            Math.round((base + 100) * 0.1) +
            " and t.tax=" +
            Math.round((base + 100) * 0.9 * 0.05) +
            " from public.pos_sales p join bm_reports.tickets t on t.sale=p.id where p.id='" +
            receipt.sale_id +
            "'",
        ),
        "t",
      );
      assert.throws(() => work("checkout", { ...extra, cash: 11000 }));
      assert.equal(work("checkout", extra).sale_id, receipt.sale_id);
      assert.equal(+idOf("products", "stock", shopA), item.stock - 2);
      assert.ok(
        work("day", { day: sql("select (now() at time zone 'Asia/Yangon')::date") }).sales.some(
          (s) => s.id === receipt.sale_id,
        ),
      );
      await grant("adjust", false);
      assert.throws(() => work("checkout", { ...extra, key: crypto.randomUUID() }));
      for (const tool of ["orders", "manage", "products", "stock", "reports", "chat"])
        await grant(tool, true);
      assert.ok(work("inventory").rows.length);
      const order = work("orders", { statuses: ["confirmed"] }).rows[0];
      const detail = work("detail", { id: order.id });
      assert.ok(detail.order_items && !("phone" in detail));
      assert.equal(work("detail", { id: idOf("orders", "id", shopB).slice(0, 36) }), null);
      assert.ok(work("inbox").some((x) => x.id === conversation));
      const sent = work("send", { id: conversation, body: "Staff test", key: crypto.randomUUID() });
      assert.ok(work("messages", { id: conversation }).some((x) => x.id === sent.id));
      sql(
        "update public.conversations set last_message='Badge fixture',last_message_at=now() where id='" +
          conversation +
          "'",
      );
      assert.equal(work("unread"), 1);
      assert.equal(work("unread", {}, B), null);
      assert.ok(work("flag", { id: conversation, read_at: "infinity" }));
      assert.equal(work("unread"), 0);
      assert.ok(
        work("flag", { id: conversation, read_at: "epoch", archived_at: new Date().toISOString() }),
      );
      assert.equal(work("unread"), 0);
      assert.ok(
        work("flag", { id: conversation, archived_at: null, pinned_at: new Date().toISOString() }),
      );
      assert.equal(work("unread"), 1);
      assert.equal(work("states").length, 1);
      assert.equal(work("messages", { id: idOf("conversations", "id", shopB) }), null);
      for (const [tool, op] of [
        ["pos", "catalog"],
        ["chat", "inbox"],
        ["manage", "orders"],
        ["orders", "orders"],
        ["stock", "inventory"],
        ["products", "inventory"],
      ]) {
        await grant(tool, false);
        if (!["manage", "stock"].includes(tool)) assert.equal(work(op), null);
      }
      assert.equal(work("unread"), null);
      await control(oa, shopA, second.id, "enabled", false);
      assert.equal(work("orders"), null);
      if (process.argv.includes("--guest")) {
        stage = "guest setup";
        sql(content("supabase/pending/merchandise-only.sql"));
        sql(content("supabase/pending/guest-checkout.sql"));
        sql(
          "update shops set offers_pickup=true,offers_delivery=true where id in ('" +
            shopA +
            "','" +
            shopB +
            "')",
        );
        const closed = sql(
          "insert into shops(name,slug,owner_id) values('Closed','offline-test','" +
            ob.id +
            "') returning id",
        );
        const makeItem = (shop) =>
          sql(
            "insert into products(shop_id,name,price,stock) values('" +
              shop +
              "','Fixture tea',1500,10) returning id",
          );
        const pa = makeItem(shopA),
          pb = makeItem(shopB);
        const items = (p) =>
          JSON.stringify([{ product_id: p, quantity: 1, expected_unit_price: 1500 }]);
        const place = (shop, p, key, method = "pickup", address = "", phone = "0912345678") =>
          "set role service_role;select place_guest_order('" +
          shop +
          "','" +
          items(p) +
          "','" +
          method +
          "','Fixture Guest','" +
          phone +
          "','" +
          address +
          "','" +
          key.repeat(64) +
          "')";
        const parallel = (q) =>
          new Promise((res, rej) => {
            const proc = spawn("psql.exe", ["-X", "-qAt", "-v", "ON_ERROR_STOP=1"], {
              env,
              windowsHide: true,
            });
            let out = "",
              err = "";
            proc.stdout.on("data", (b) => (out += b));
            proc.stderr.on("data", (b) => (err += b));
            proc.once("error", rej);
            proc.once("close", (code) => (code ? rej(Error(err)) : res(out.trim())));
            proc.stdin.end(q);
          });
        stage = "guest scope and concurrency";
        assert.throws(() => sql(place(closed, pa, "a")), /GUEST_CHECKOUT_OFF/);
        assert.throws(() => sql(place(shopA, pb, "b")), /PRODUCT_UNAVAILABLE/);
        assert.throws(() => sql(place(shopB, pb, "c", "delivery")), /INVALID_ADDRESS/);
        sql("update shops set offers_pickup=false where id='" + shopB + "'");
        assert.throws(() => sql(place(shopB, pb, "d")), /METHOD_UNAVAILABLE/);
        sql("update shops set offers_pickup=true where id='" + shopB + "'");
        const first = place(shopA, pa, "1");
        const [n, again] = await Promise.all([parallel(first), parallel(first)]);
        assert.equal(n, again);
        assert.ok(+n > 0);
        assert.equal(sql("select stock from products where id='" + pa + "'"), "9");
        assert.throws(() => sql(place(shopB, pb, "1")), /IDEMPOTENCY_MISMATCH/);
        const cap = await Promise.allSettled([
          parallel(place(shopA, pa, "2")),
          parallel(place(shopA, pa, "3", "pickup", "", "+95912345678")),
        ]);
        assert.equal(cap.filter((x) => x.status === "fulfilled").length, 1);
        assert.match(String(cap.find((x) => x.status === "rejected")?.reason), /GUEST_LIMIT/);
        assert.equal(sql(first), n);
        assert.equal(sql("select stock from products where id='" + pa + "'"), "8");
        const bn = sql(place(shopB, pb, "4", "delivery", "Test street"));
        assert.equal(
          sql(
            "select count(*) from orders where customer_id is null and status='pending' and subtotal=1500 and total=1500 and delivery_fee=0",
          ),
          "3",
        );
        console.log(
          "PASS eligible pickup/delivery, unavailable shop, wrong product, phone cap race, separate quotas, replay and stock",
        );
        stage = "guest permissions";
        for (const [person, expected] of [
          [oa, 2],
          [ob, 1],
          [admin, 0],
          [customer, 0],
          [isolated, 0],
        ]) {
          const { data, error } = await person.c
            .from("orders")
            .select("shop_id,phone,address")
            .is("customer_id", null);
          assert.ifError(error);
          assert.equal(data.length, expected);
          if (expected)
            assert.ok(
              data.every((o) => o.shop_id === (person === oa ? shopA : shopB) && !!o.phone),
            );
        }
        await control(oa, shopA, second.id, "enabled", true);
        await grant("orders", true);
        const view = (await call("orders")).rows.find((o) => +o.order_no === +n);
        assert.ok(view.guest && !view.guest_contact && !view.phone);
        const guestId = sql("select id from orders where order_no=" + n);
        const detail = () => work("detail", { id: guestId });
        assert.equal(detail().guest, true);
        assert.equal(detail().guest_contact, null);
        assert.equal(
          work("detail", { id: sql("select id from orders where order_no=" + bn) }),
          null,
        );
        assert.ok(
          work("orders", { statuses: ["pending"], limit: 100, offset: 0 }).rows.some(
            (row) => row.guest && +row.order_no === +n && !row.guest_contact,
          ),
        );
        assert.equal(await call("queue"), null);
        await grant("manage", true);
        assert.equal(detail().guest_contact.phone, "0912345678");
        await grant("orders", false);
        assert.equal(detail().total, null);
        assert.equal(detail().guest_contact.phone, "0912345678");
        await grant("orders", true);
        const queue = (await call("queue")).rows;
        assert.equal(queue.find((o) => +o.order_no === +n).guest_contact.phone, "0912345678");
        assert.equal(await call("queue", { slug: B }), null);
        assert.ok(
          (
            await call("advance", {
              key: alloc(),
              number: +n,
              status: "confirmed",
              expected: "pending",
            })
          ).ok,
        );
        await grant("manage", false);
        assert.equal(await call("queue"), null);
        assert.equal(detail().guest_contact, null);
        const bid = sql("select id from orders where order_no=" + bn);
        assert.throws(
          () =>
            sql(
              "set request.jwt.claim.sub='" +
                oa.id +
                "';set role authenticated;select update_order_status('" +
                bid +
                "','confirmed')",
            ),
          /FORBIDDEN/,
        );
        sql(
          "set request.jwt.claim.sub='" +
            ob.id +
            "';set role authenticated;select update_order_status('" +
            bid +
            "','confirmed')",
        );
        assert.equal(
          sql(
            "select count(*) from order_status_history where order_id='" +
              bid +
              "' and status='confirmed' and changed_by='" +
              ob.id +
              "'",
          ),
          "1",
        );
        assert.equal(
          sql(
            "select count(*) from order_items i join sale_line_costs l on l.line_id=i.id and l.line_type='order' where i.order_id='" +
              bid +
              "'",
          ),
          "1",
        );
        const lookup = "set role service_role;select guest_order_status(repeat('4',64))";
        const found = JSON.parse(sql(lookup));
        assert.equal(found.status, "confirmed");
        assert.equal(found.total, 1500);
        assert.ok(
          !JSON.stringify(found).includes("Test street") &&
            !JSON.stringify(found).includes("Fixture Guest"),
        );
        assert.equal(sql("select guest_order_status('" + bn + "')"), "");
        for (const role of ["anon", "authenticated"])
          assert.equal(
            sql(
              "select count(*) from pg_proc where proname in ('guest_budget','guest_order_status','place_guest_order') and has_function_privilege('" +
                role +
                "',oid,'execute')",
            ),
            "0",
          );
        console.log(
          "PASS owner, Admin and Staff scopes, revocation, both confirmation paths, private tracking",
        );
        stage = "guest coexistence";
        const normal =
          "set request.jwt.claim.sub='" +
          customer.id +
          "';set role authenticated;select place_order('" +
          shopB +
          "','" +
          items(pb) +
          "','pickup','Customer','091111111',null,'','','signed-replay')";
        const signed = sql(normal);
        assert.equal(sql(normal), signed);
        assert.equal(sql("select customer_id from orders where id='" + signed + "'"), customer.id);
        assert.equal(sql("select stock from products where id='" + pb + "'"), "8");
        sql(content("supabase/pending/guest-checkout.rollback.sql"));
        assert.deepEqual(JSON.parse(sql(lookup)), found);
        assert.equal(sql("select count(*) from pg_proc where proname='place_guest_order'"), "0");
        console.log(
          "PASS signed-in checkout with both migrations and guest tracking after rollback",
        );
      }
      sql(content("supabase/pending/staff-workspace.rollback.sql"));
    }
    console.log("PASS shared workspace scope, adjustments, replay, flags, revocation, rollback");
    sql(content("supabase/pending/staff-reports.rollback.sql"));
    assert.equal(
      sql("select to_regprocedure('public.staff_report_range_v1(uuid,text,date,date)') is null"),
      "t",
    );
    assert.equal(report("read", range).sales.length, 2);
    console.log(
      "PASS restricted Staff receipts, exports denied, scoped grants, revocation and rollback",
    );
    sql(content("supabase/pending/reporting.rollback.sql"));
    console.log("PASS isolated Latte sale, replay, ten dimensions, cash close and rollback");
  }
  stage = "rollback";
  sql(content("supabase/pending/staff-access.rollback.sql"));
  assert.equal(sql("select count(*) from staff_access.members"), "4");
  assert.equal(sql("select to_regprocedure('public.staff_access_v1(text,jsonb)') is null"), "t");
  await verify("rollback");
} catch (e) {
  console.error(
    "FAIL",
    stage,
    e.code || e.status || "test failed",
    e.stack
      ?.split("\n")
      .filter((line) => line.includes("test-staff-access.mjs:"))
      .slice(-1),
  );
  process.exitCode = 1;
} finally {
  proxy?.close();
  for (const child of children) child.kill();
  if (up) run("pg_ctl", ["-D", dbdir + "/pg", "-m", "fast", "-w", "stop"]);
  if (dbdir.startsWith(resolve(tmpdir(), "bm-account-test-")))
    rmSync(dbdir, { recursive: true, force: true, maxRetries: 3 });
  process.exit(process.exitCode || 0);
}
