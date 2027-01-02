const fs = require("node:fs"),
  os = require("node:os"),
  cp = require("node:child_process"),
  path = require("node:path");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "st-msg-")),
  env = {
    ...process.env,
    PGHOST: "127.0.0.1",
    PGPORT: "55763",
    PGCLIENTENCODING: "UTF8",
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
      "-h 127.0.0.1 -p 55763",
      "-l",
      dir + "/log",
      "-w",
      "start",
    ]);
    up = true;
    const i = (n) => "00000000-0000-4000-b000-" + String(n).padStart(12, "0"),
      q = (n) => "'" + i(n) + "'";

    const assert = require("node:assert/strict"),
      read = fs.readFileSync,
      readdirSync = fs.readdirSync,
      repo = process.cwd();
    let stage = "";
    sql(`create role anon;create role authenticated;create role service_role;
    create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz default now(),raw_user_meta_data jsonb default '{}',deleted_at timestamptz,banned_until timestamptz);`);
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

    const mig = (p) =>
      content(
        "supabase/migrations/" + fs.readdirSync("supabase/migrations").find((f) => f.startsWith(p)),
      );
    const pending = (f) => sql(content("supabase/pending/" + f + ".sql"));
    sql(
      mig("20261114101231")
        .split("ALTER TABLE public.products ADD COLUMN shop_category_id")[0]
        .split("GRANT SELECT")[0] +
        "alter table products add column if not exists shop_category_id uuid;",
    );
    sql(mig("20261213194426"));
    pending("reporting");
    sql(mig("20261119070810"));
    sql(`create schema storage;
      create table storage.buckets(id text primary key, public boolean, file_size_limit bigint);
      create table storage.objects(bucket_id text, name text, metadata jsonb, user_metadata jsonb);
      insert into storage.buckets values('chat-private',false,2097152);
      alter table storage.objects enable row level security;`);
    for (const f of [
      "staff-reports",
      "staff-workspace",
      "merchandise-only",
      "guest-checkout",
      "chat-controls",
      "chat-interactions",
      "chat-receipts",
      "chat-r2",
      "chat-caption",
      "product-choices",
    ])
      pending(f);
    pending("manual-payments");
    pending("manual-payments.rollback");
    pending("product-choices.rollback");
    pending("chat-caption.rollback");
    assert.equal(sql("select count(*) from bm_chat.r2_control"), "1");
    pending("chat-caption");
    pending("product-choices");
    pending("manual-payments");
    console.log("PASS install, empty rollback, reinstall");
    sql(`insert into auth.users(id,email) values ${[1, 2, 3, 4, 5].map((n) => "(" + q(n) + ",'user" + n + "@example.test')")};
     insert into shops(id,name,slug,owner_id,status,is_active,offers_pickup) values(${q(10)},'Shop A','shop-a',${q(1)},'approved',true,true),(${q(11)},'Shop B','shop-b',${q(4)},'approved',true,true);
     insert into user_roles(user_id,role) values (${q(5)},'admin');set request.jwt.claim.sub=${q(5)}; update shops set status='approved',is_active=true;
     insert into products(id,shop_id,name,price,stock) values ${[20, 21, 22, 23].map((n) => "(" + q(n) + "," + q(n === 23 ? 11 : 10) + ",'Sample',1000,10)")};`);

    const auth = (n) => "set role authenticated; set request.jwt.claim.sub=" + q(n) + ";";
    const j = (v) => "'" + JSON.stringify(v) + "'::jsonb";
    const rpc = (n, op, p, a = {}) =>
      sql(auth(n) + "select product_choices_v1('" + op + "'," + q(p) + "," + j(a) + ")");
    const v = (id, size, stock) => ({
      id: i(id),
      attrs: { Size: size },
      stock,
      price: 1500,
      cost: 800,
      barcode: "scan" + id,
      sku: "sku" + id,
    });
    const data = {
      revision: 0,
      variants: [v(30, "S", 4), v(31, "L", 2)],
      groups: [{ name: "Extras", min: 1, max: 2, ids: [i(40), i(41)] }],
      addons: [
        { id: i(40), name: "Egg", price: 200, cost: 100, stock: 5, enabled: true },
        { id: i(41), name: "Hot", price: 0, stock: null, enabled: true },
      ],
    };
    assert.throws(() => rpc(3, "save", 20, data), /FORBIDDEN/);
    rpc(1, "save", 20, data);
    const cfg = JSON.parse(rpc(2, "get", 20));
    assert.equal(cfg.variants[0].cost, undefined);
    assert.throws(
      () => rpc(1, "save", 21, { ...data, variants: [{ ...v(33, "X", 1), sku: "SCAN30" }] }),
      /DUPLICATE_CODE/,
    );
    rpc(4, "save", 23, {
      ...data,
      variants: [{ ...v(33, "X", 1), sku: "SCAN30" }],
      groups: [],
      addons: [],
    });
    rpc(1, "save", 21, { ...data, variants: [], addons: [] });
    const stock = () =>
      sql(
        "select stock||','||(select stock from bm_choices.addons where id=" +
          q(40) +
          ") from products where id=" +
          q(20),
      );
    assert.equal(stock(), "6,5");
    const row = (p = 20, variant = 30, opt = 40, price = 1700) => ({
      product_id: i(p),
      quantity: 1,
      expected_unit_price: price,
      selection: { version: 1, variant: variant ? i(variant) : null, addons: { [i(opt)]: 1 } },
    });
    const order = (rows, key) =>
      auth(2) +
      "select place_order(" +
      q(10) +
      "," +
      j(rows) +
      ",'pickup','Sample','0912345678',null,null,null,'" +
      key +
      "')";
    const sale = (rows, key, amt) =>
      auth(1) +
      "select pos_checkout(" +
      q(10) +
      "," +
      j(rows) +
      ",'cash'," +
      amt +
      "," +
      amt +
      ",'" +
      key +
      "')";
    const a = row(),
      b = row(20, 31, 41, 1500);
    assert.throws(() => sql(order([row(20, 33)], "invalid01")), /OUT_OF_STOCK/);
    assert.throws(() => sql(order([row(20, 30, 42)], "invalid02")), /INVALID_ITEMS/);
    assert.throws(() => sql(order([row(20, 30, 40, 1)], "invalid03")), /PRICE_CHANGED/);
    assert.throws(
      () => sql(order([{ ...a, selection: { ...a.selection, addons: {} } }], "no-extra")),
      /INVALID_ITEMS/,
    );
    assert.throws(() => sql(order([row(23, 33)], "cross-01")), /PRODUCT_UNAVAILABLE/);
    assert.throws(
      () => sql(auth(1) + "update products set stock=35 where id=" + q(20)),
      /permission denied|VARIANT_STOCK/,
    );
    assert.throws(() => sql("update products set stock=35 where id=" + q(20)), /VARIANT_STOCK/);
    assert.throws(() => sql("update products set sku='sku30' where id=" + q(21)), /DUPLICATE_CODE/);
    assert.throws(() => sql(auth(2) + "select * from bm_choices.variants"), /permission denied/);
    const before = JSON.parse(rpc(1, "edit", 20));
    const cmd = order([a, b], "online01"),
      oid = sql(cmd);
    assert.equal(sql(cmd), oid);
    assert.equal(stock(), "4,4");
    const cancel = auth(1) + "select update_order_status('" + oid + "','cancelled')";
    assert.throws(() => rpc(1, "save", 20, before), /STALE/);
    sql(cancel);
    try {
      sql(cancel);
    } catch (e) {
      assert.match(String(e), /INVALID|CANCEL|STATUS|TRANSITION/);
    }

    assert.equal(stock(), "6,5");
    const ticket = sale([a, b], "counter-0001", 3200),
      sid = JSON.parse(sql(ticket)).sale_id;
    assert.equal(JSON.parse(sql(ticket)).replayed, true);
    assert.equal(stock(), "4,4");
    assert.equal(
      sql("select count(*) from sale_line_costs where line_type='pos' and unit_cost=900"),
      "1",
    );
    assert.equal(
      sql("select count(*) from sale_line_costs where line_type='pos' and unit_cost is null"),
      "1",
    );
    sql(auth(1) + "select pos_void_sale('" + sid + "','Customer return',true)");
    assert.equal(stock(), "6,5");
    console.log(
      "PASS scoped codes, variants, immutable costs, invalid selection, retries, cancellation and POS void",
    );
    const report = () =>
      JSON.parse(
        sql(
          auth(1) +
            "select shop_reporting(" +
            q(10) +
            ",'read',jsonb_build_object('start',current_date-1,'end',current_date+1))",
        ),
      );
    assert.equal(report().sales.length, 0);
    const guest =
      "set role service_role;select place_guest_order(" +
      q(10) +
      "," +
      j([row(21, null, 40, 1200)]) +
      ",'pickup','Example','0911111111',null,repeat('a',64))";
    assert.equal(sql(guest), sql(guest));
    assert.equal(stock(), "6,4");
    sql(order([{ product_id: i(22), quantity: 1, expected_unit_price: 1000 }], "simple01"));
    sql(
      "insert into staff_access.members(id,shop_id,owner_id,account_id,display_name,email,tools)values(" +
        [50, 10, 1, 3].map(q) +
        ",'Test','user3@example.test','{pos}')",
    );
    const scan = () => rpc(3, "scan", 10, { membership: i(50), slug: "shop-a", code: "SCAN30" });
    assert.equal(JSON.parse(scan()).variant, i(30));
    const staff =
      auth(3) +
      "select staff_workspace_v1(" +
      q(50) +
      ",'shop-a','checkout'," +
      j({
        key: i(51),
        items: [{ ...b, price: 1500 }],
        payment: "cash",
        cash: 1500,
        expectedTotal: 1500,
      }) +
      ")";
    assert.ok(JSON.parse(sql(staff)).sale_id);
    assert.equal(stock(), "5,4");
    sql("update staff_access.members set active=false");
    assert.throws(scan, /FORBIDDEN/);
    assert.equal(sql(staff), "");
    const race = (code) =>
      new Promise((resolve) => {
        const proc = cp.spawn("psql.exe", ["-XAtq", "-v", "ON_ERROR_STOP=1"], { env });
        let err = "";
        proc.stderr.on("data", (d) => (err += d));
        proc.on("close", (n) =>
          resolve(n === 0 ? "sold" : err.includes("OUT_OF_STOCK") ? "out" : err),
        );
        proc.stdin.end(code);
      });
    assert.deepEqual(
      (
        await Promise.all([race(order([b], "lastunit")), race(sale([b], "lastunit2", 1500))])
      ).sort(),
      ["out", "sold"],
    );
    assert.equal(stock(), "4,4");
    const extras = { base: 1700, amount: 300, modifier: "Custom", discount: 10, rate: 5 };
    const adjusted =
      auth(1) +
      "select shop_reporting(" +
      q(10) +
      ",'sell'," +
      j({
        items: [a],
        extras,
        cash: 2000,
        expectedTotal: 1890,
        payment: "cash",
        key: "adjust-case",
      }) +
      ")";
    const sold = JSON.parse(sql(adjusted));
    assert.equal(JSON.parse(sql(adjusted)).replayed, true);
    const snapshot = () => report().sales.find((x) => x.id === sold.sale_id);
    assert.equal(snapshot().net, 1800);
    assert.equal(snapshot().items[0].cost, 900);
    assert.match(snapshot().items[0].name, /Egg/);
    assert.equal(report().online.length, 0);
    const updated = JSON.parse(rpc(1, "edit", 20));
    updated.variants[0].cost = 500;
    updated.variants[0].price = 999;
    updated.addons.find((x) => x.id === i(40)).enabled = false;
    rpc(1, "save", 20, updated);
    assert.equal(snapshot().items[0].cost, 900);
    assert.equal(snapshot().items[0].amount, 1700);
    assert.throws(() => sql(order([row(21, null, 40, 1200)], "disabled")), /PRODUCT_UNAVAILABLE/);
    console.log(
      "PASS immutable price/cost and manual modifier, discount, tax, excluded void and pending orders, disabled add-on",
    );
    const shopPay = (n, op, x = {}, s = 10) =>
      JSON.parse(sql(auth(n) + "select shop_pay_v1('" + op + "'," + q(s) + "," + j(x) + ")"));
    const method = {
      method: "KBZPay",
      holder: "Sample",
      account: "1234",
      note: "Sample only",
      enabled: true,
      rev: 0,
    };
    assert.deepEqual(shopPay(2, "list"), []);
    assert.throws(() => shopPay(4, "save", method), /FORBIDDEN/);
    shopPay(1, "save", method);
    assert.deepEqual(shopPay(2, "list", {}, 11), []);
    const payment = { ...shopPay(2, "list")[0], amount: 1000 };
    const simple = { product_id: i(22), quantity: 1, expected_unit_price: 1000, payment };
    const make = (k) => sql(order([simple], k));
    const beforeTransfer = stock();
    const configured = row(20, 30, 41, 999);
    configured.selection.version = 2;
    configured.payment = { ...payment, amount: 999 };
    const transferOrder = order([configured], "choice-paid");
    const variantOrder = sql(transferOrder);
    assert.equal(sql(transferOrder), variantOrder);
    assert.notEqual(stock(), beforeTransfer);
    sql(auth(1) + "select update_order_status('" + variantOrder + "','cancelled')");
    assert.equal(stock(), beforeTransfer);
    assert.throws(
      () => sql(order([{ ...simple, expected_unit_price: 1 }], "changed01")),
      /PRICE_CHANGED/,
    );
    const replay = order([simple], "transfer01");
    const startUnits = Number(sql("select stock from products where id=" + q(22)));
    assert.deepEqual(await Promise.all([race(replay), race(replay)]), ["sold", "sold"]);
    assert.equal(Number(sql("select stock from products where id=" + q(22))), startUnits - 1);
    assert.throws(() => sql(replay.replace(q(10), q(11))), /IDEMPOTENCY_MISMATCH/);
    const id = make("transfer01");
    assert.equal(make("transfer01"), id);
    const pay = (n, op, rev = 0, fields = {}, target = id) =>
      JSON.parse(
        sql(
          auth(n) +
            "select order_pay_v1('" +
            target +
            "','" +
            op +
            "'," +
            j({ rev, amount: 1000, ...fields }) +
            ")",
        ),
      );
    assert.throws(() => pay(4, "read"), /FORBIDDEN/);
    assert.throws(() => pay(2, "paid"), /FORBIDDEN/);
    assert.throws(() => pay(2, "submit", 0, { photo: "bad" }), /IMAGE/);
    const ev = (n, op, a, key = "b") =>
      JSON.parse(
        sql(
          "set role service_role;select evidence_v1(" +
            (n ? q(n) + ",null" : "null,repeat('" + key + "',64)") +
            ",'" +
            op +
            "'," +
            j(a) +
            ")",
        ),
      );
    const args = { ident: id, rev: 0, fingerprint: "d".repeat(64) };
    assert.throws(
      () => sql(auth(2) + "select evidence_v1(null,null,'reap','{}')"),
      /permission denied/,
    );
    assert.throws(() => ev(2, "reserve", args), /PAUSED/);
    sql("update bm_pay.capacity set paused=false,writes=true,reviewed=now()");
    for (const n of [1, 4]) assert.throws(() => ev(n, "reserve", args), /FORBIDDEN/);
    sql(
      "insert into bm_pay.objects(shop,principal,method,revision,fingerprint) select " +
        q(10) +
        "," +
        q(1) +
        ",'test',1,'f' from generate_series(1,127)",
    );
    const reserve =
      "set role service_role;select evidence_v1(" + q(2) + ",null,'reserve'," + j(args) + ")";
    const results = await Promise.all([race(reserve), race(reserve)]);
    assert.equal(results.filter((x) => x === "sold").length, 1);
    assert.equal(results.filter((x) => x.includes("MEDIA_FULL")).length, 1);
    sql("delete from bm_pay.objects where method='test' or state='pending'");
    sql(
      "insert into bm_pay.operations(principal,shop,kind,bytes) select " +
        q(2) +
        "," +
        q(10) +
        ",'put',0 from generate_series(1,6)",
    );
    assert.throws(() => ev(2, "reserve", args), /MEDIA_FULL/);
    sql("delete from bm_pay.operations where bytes=0");
    const abandoned = ev(2, "reserve", args);
    sql("update bm_pay.objects set created=now()-interval '2 days'");
    assert.equal(ev(1, "reap", {}).id, abandoned.id);
    assert.throws(() => pay(2, "submit", 0, { photo: abandoned.id }), /IMAGE/);
    ev(1, "deleted", abandoned);
    sql("insert into bm_pay.operations(kind,bytes) values('get',67108864)");
    assert.throws(() => ev(2, "reserve", args), /MEDIA_FULL/);
    sql("delete from bm_pay.operations where bytes=67108864");
    const finish = (n, a) => {
      const { id } = ev(n, "reserve", a);
      return ev(n, "finish", { ...a, id, bytes: 2048, sha: "e".repeat(64) }).id;
    };
    const photo = finish(2, args);
    const view = { ident: id, id: photo };
    assert.equal(ev(2, "reserve", args).reuse, true);
    assert.throws(() => ev(2, "read", view), /FORBIDDEN/);
    assert.equal(pay(2, "submit", 0, { reference: "sample", photo }).state, "pending");
    assert.throws(() => pay(2, "submit"), /STALE/);
    sql("update staff_access.members set active=true,view_orders=true");
    assert.throws(() => pay(3, "read"), /FORBIDDEN/);
    shopPay(1, "reviewer", { member: i(50), enabled: true });
    for (const n of [1, 2, 3]) assert.equal(ev(n, "read", view).bytes, 2048);
    assert.throws(() => ev(4, "read", view), /FORBIDDEN/);
    assert.equal(pay(3, "read").photo, photo);
    sql("update staff_access.members set active=false");
    assert.throws(() => ev(3, "read", view), /FORBIDDEN/);
    assert.throws(() => pay(3, "read"), /FORBIDDEN/);
    sql("update staff_access.members set active=true");
    assert.throws(() => pay(3, "read"), /FORBIDDEN/);
    shopPay(1, "reviewer", { member: i(50), enabled: true });
    assert.throws(() => pay(3, "paid", 1, { amount: 2 }), /STALE/);
    assert.equal(pay(3, "resubmit", 1).state, "resubmit");
    assert.throws(() => pay(2, "submit", 2), /LIMIT/);
    const wait = () => sql("update bm_pay.events set stamp=now()-interval '1 minute'");
    wait();
    pay(2, "submit", 2);
    pay(1, "rejected", 3);
    wait();
    pay(2, "submit", 4);
    assert.equal(pay(3, "paid", 5).state, "paid");
    assert.throws(() => pay(3, "paid", 5), /STALE/);
    shopPay(1, "reviewer", { member: i(50), enabled: false });
    assert.throws(() => pay(3, "read"), /FORBIDDEN/);
    sql(auth(1) + "select update_order_status('" + id + "','cancelled')");
    assert.equal(pay(2, "read").state, "refund_review");
    assert.equal(pay(1, "refunded", 7).state, "refunded");
    const unpaid = make("manual-no-transfer");
    sql(auth(1) + "select update_order_status('" + unpaid + "','cancelled')");
    assert.equal(pay(1, "no_transfer", 1, {}, unpaid).state, "no_transfer");
    assert.throws(() => pay(2, "submit", 2, {}, unpaid), /FORBIDDEN/);
    assert.equal(sql("select count(*) from bm_pay.payments where oid='" + oid + "'"), "0");
    const place =
      "set role service_role;select place_guest_order(" +
      q(10) +
      "," +
      j([simple]) +
      ",'pickup','Example','0999999999',null,repeat('b',64))";
    assert.equal(sql(place), sql(place));
    assert.throws(() => ev(null, "read", view), /FORBIDDEN/);
    assert.throws(() => ev(null, "reserve", args, "c"), /no rows/);
    const guestPic = finish(null, args);
    const track = (k, op) =>
      "select guest_pay_v1(repeat('" +
      k +
      "',64),'" +
      op +
      "'," +
      j({ amount: 1000, rev: 0, photo: guestPic }) +
      ")";
    assert.throws(() => sql(auth(2) + track("b", "read")), /permission denied/);
    assert.throws(() => sql(track("c", "read")), /no rows/);
    assert.equal(JSON.parse(sql("set role service_role;" + track("b", "submit"))).state, "pending");
    assert.equal(ev(null, "read", { id: guestPic }).id, guestPic);
    const qa = { shop: i(10), method: method.method, rev: 1, fingerprint: "a".repeat(64) };
    assert.throws(() => finish(4, qa), /FORBIDDEN/);
    const qr = finish(1, qa);
    shopPay(1, "save", { ...method, rev: 1, qr });
    const snap = sql(order([{ ...simple, payment: { ...payment, rev: 2 } }], "snapshot01"));
    shopPay(1, "save", { ...method, account: "changed", rev: 2, enabled: false });
    assert.equal(ev(2, "read", { ident: snap, id: qr }).id, qr);
    assert.equal(sql("select count(*) from bm_pay.objects where state='linked'"), "3");
    assert.equal(pay(2, "read").account, "1234");
    assert.throws(() => make("disabled01"), /PRICE_CHANGED/);
    assert.throws(() => pending("manual-payments.rollback"), /Retain financial/);
    console.log(
      "PASS manual transfer, scoped evidence, guest, review, revocation, cancellation and history",
    );
    assert.throws(() => pending("product-choices.rollback"), /Retain choices/);
    console.log(
      "PASS guest shared pool, simple order, Staff POS and revoked access, last-unit race, populated rollback blocked",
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
