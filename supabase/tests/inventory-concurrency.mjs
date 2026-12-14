// Run from the project checkout with the environment variable BAGO_PG_BIN set to the
// directory containing PostgreSQL's initdb and pg_ctl: bun supabase/tests/inventory-concurrency.mjs
// This starts its own disposable loopback cluster. It never reads DATABASE_URL or Supabase settings.
import assert from "node:assert/strict";
import { access, mkdtemp, readFile, readdir, realpath, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SQL, sleep, spawnSync } from "bun";

const bin = process.env.BAGO_PG_BIN;
assert.ok(bin, "Set BAGO_PG_BIN to the local PostgreSQL bin directory.");
const executable = process.platform === "win32" ? ".exe" : "";
const migrations = fileURLToPath(new URL("../migrations/", import.meta.url));

// Local stand-ins for the Supabase infrastructure referenced by the tracked migrations.
// The application tables, RPCs, policies, and triggers come from the migrations themselves.
const platform = `
  create role anon;
  create role authenticated;
  create role service_role;
  create schema auth;
  create table auth.users (id uuid primary key, raw_user_meta_data jsonb default '{}'::jsonb);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant usage on schema auth to anon, authenticated, service_role;
  create schema storage;
  create table storage.objects (bucket_id text, name text);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as $$
    select string_to_array(name, '/')
  $$;
  create publication supabase_realtime;
`;

function postgresCommand(program, ...args) {
  const result = spawnSync([join(bin, program + executable), ...args]);
  if (!result.success) {
    throw new Error(`${program} failed\n${result.stdout.toString()}\n${result.stderr.toString()}`);
  }
}

async function localPort() {
  const listener = createServer();
  await new Promise((resolve, reject) => {
    listener.once("error", reject);
    listener.listen(0, "127.0.0.1", resolve);
  });
  const { port } = listener.address();
  await new Promise((resolve, reject) => listener.close((err) => (err ? reject(err) : resolve())));
  return port;
}

async function bootstrap(sql) {
  await sql.unsafe(platform).simple();
  for (const file of (await readdir(migrations)).filter((name) => name.endsWith(".sql")).sort()) {
    try {
      await sql.unsafe(await readFile(join(migrations, file), "utf8")).simple();
    } catch (cause) {
      throw new Error(`Local migration fixture failed at ${file}`, { cause });
    }
  }
}

async function fixture(sql) {
  const [owner, customer, admin, shop, product] = Array.from({ length: 5 }, () =>
    crypto.randomUUID(),
  );
  await sql.begin(async (tx) => {
    await tx`insert into auth.users (id) values (${owner}), (${customer}), (${admin})`;
    await tx`insert into public.user_roles (user_id, role) values (${admin}, 'admin')`;
    await tx`select set_config('request.jwt.claim.sub', ${admin}, true)`;
    await tx`insert into public.shops (id, owner_id, slug, name, status)
      values (${shop}, ${owner}, ${shop}, 'Inventory race fixture', 'approved')`;
    await tx`insert into public.products (id, shop_id, name, price, stock)
      values (${product}, ${shop}, 'Last unit', 100, 1)`;
  });
  return { owner, customer, admin, shop, product };
}

function purchase(sql, kind, item, hooks = {}) {
  const account = hooks.account ?? (kind === "pos" ? item.owner : item.customer);
  const line = { product_id: item.product, quantity: 1 };
  if (hooks.expectedUnitPrice !== undefined) line.expected_unit_price = hooks.expectedUnitPrice;
  const items = JSON.stringify([line]);
  const key = hooks.key ?? `inventory-race-${item.product}-${kind}`;
  return sql.begin(async (tx) => {
    await tx`set local role authenticated`;
    await tx`set local statement_timeout = '8s'`;
    await tx`select set_config('request.jwt.claim.sub', ${account}, true)`;
    const [{ pid }] = await tx`select pg_backend_pid() as pid`;
    hooks.onStart?.(pid);
    const [{ id }] =
      kind === "pos"
        ? await tx`select public.pos_checkout(${item.shop}::uuid, ${items}::text::jsonb,
            'cash', null::integer, 100, ${key})->>'sale_id' as id`
        : await tx`select public.place_order(${item.shop}::uuid, ${items}::text::jsonb,
            'pickup'::public.delivery_method, 'Fixture customer', '123456', null::uuid,
            null::text, null::text, ${key})::text as id`;
    assert.ok(id, `${kind} returned a transaction ID`);
    await hooks.beforeCommit?.(id, pid);
    return id;
  });
}

async function waitForContention(sql, winner, contender) {
  const deadline = Date.now() + 4_000;
  while (Date.now() < deadline) {
    const [{ blocked }] =
      await sql`select ${winner}::int = any(pg_blocking_pids(${contender}::int)) as blocked`;
    if (blocked) return;
    await sleep(20);
  }
  assert.fail("The two purchase RPCs did not contend for the last unit concurrently.");
}

async function competingPurchases(sql, item, winnerKind, contenderKind, expectedUnitPrice) {
  const winnerRan = Promise.withResolvers();
  const contenderStarted = Promise.withResolvers();
  const releaseWinner = Promise.withResolvers();

  const winner = purchase(sql, winnerKind, item, {
    expectedUnitPrice,
    beforeCommit(id, pid) {
      winnerRan.resolve({ id, pid });
      return releaseWinner.promise;
    },
  });
  // Fail promptly if the RPC errors before reaching the commit barrier.
  const winning = await Promise.race([
    winnerRan.promise,
    winner.then(() => assert.fail("The first purchase did not reach the commit barrier")),
  ]);
  const contender = purchase(sql, contenderKind, item, {
    expectedUnitPrice,
    onStart: contenderStarted.resolve,
  });
  const [contention, result] = await Promise.allSettled([
    (async () => {
      try {
        const contenderPid = await Promise.race([
          contenderStarted.promise,
          contender.then(() => assert.fail("The second purchase did not start a transaction")),
        ]);
        assert.notEqual(contenderPid, winning.pid, "Purchases use independent PostgreSQL sessions");
        await waitForContention(sql, winning.pid, contenderPid);
      } finally {
        releaseWinner.resolve();
        await winner;
      }
    })(),
    contender,
  ]);
  if (contention.status === "rejected") throw contention.reason;
  return { id: winning.id, contender: result };
}

async function testAdminCancellation(sql) {
  const item = await fixture(sql);
  const id = await purchase(sql, "online", item);
  const change = (account, status) =>
    sql.begin(async (tx) => {
      await tx`set local role authenticated`;
      await tx`select set_config('request.jwt.claim.sub', ${account}, true)`;
      await tx`select public.update_order_status(${id}::uuid, ${status}::public.order_status)`;
    });
  await change(item.admin, "confirmed");
  await assert.rejects(() => change(item.customer, "cancelled"), /INVALID_TRANSITION/);
  await assert.rejects(() => change(crypto.randomUUID(), "cancelled"), /FORBIDDEN/);
  await change(item.admin, "cancelled");
  await assert.rejects(() => change(item.admin, "cancelled"), /INVALID_TRANSITION/);
  const [order] = await sql`select status from public.orders where id = ${id}`;
  const movements = await sql`select delta, stock_after from public.stock_movements
    where ref_id = ${id} and reason = 'order_cancelled'`;
  assert.equal(order.status, "cancelled");
  assert.deepEqual(movements, [{ delta: 1, stock_after: 1 }]);
  console.log("administrator cancellation restores stock once and writes one ledger movement");
}

async function testLastUnit(sql, winnerKind) {
  const loserKind = winnerKind === "pos" ? "online" : "pos";
  const item = await fixture(sql);
  const winning = await competingPurchases(sql, item, winnerKind, loserKind);
  assert.equal(winning.contender.status, "rejected");
  assert.match(winning.contender.reason.message, /OUT_OF_STOCK/);

  assert.equal(await purchase(sql, winnerKind, item), winning.id, "A replay returns the same ID");
  const [result] = await sql`
    select stock,
      (select count(*)::int from public.pos_sales where shop_id = ${item.shop}) as sales,
      (select count(*)::int from public.orders where shop_id = ${item.shop}) as orders
    from public.products where id = ${item.product}
  `;
  assert.deepEqual(result, {
    stock: 0,
    sales: winnerKind === "pos" ? 1 : 0,
    orders: winnerKind === "online" ? 1 : 0,
  });
  const movements = await sql`select delta, stock_after, reason, ref_id from public.stock_movements
    where product_id = ${item.product} and reason in ('online_order', 'pos_sale')`;
  assert.deepEqual(
    [...movements],
    [
      {
        delta: -1,
        stock_after: 0,
        reason: winnerKind === "pos" ? "pos_sale" : "online_order",
        ref_id: winning.id,
      },
    ],
  );
  console.log(
    `${winnerKind} wins: ${loserKind} waits and fails OUT_OF_STOCK, replay moves no stock`,
  );
}

async function testStockReceiptReplay(sql) {
  const item = await fixture(sql);
  const key = `inventory-receipt-${item.product}`;
  const receive = () =>
    sql.begin(async (tx) => {
      await tx`set local role authenticated`;
      await tx`select set_config('request.jwt.claim.sub', ${item.owner}, true)`;
      const [{ id }] = await tx`select public.receive_stock(${item.product}::uuid, 7, 50,
        null::text, null::text, ${key})::text as id`;
      return id;
    });
  const id = await receive();
  assert.ok(id);
  assert.equal(await receive(), id, "A receipt replay returns the same ID");
  const [result] = await sql`select stock,
      (select count(*)::int from public.stock_receipts where product_id = ${item.product}) as receipts
    from public.products where id = ${item.product}`;
  assert.deepEqual(result, { stock: 8, receipts: 1 });
  const movements = await sql`select delta, stock_after, ref_id from public.stock_movements
    where product_id = ${item.product} and reason = 'stock_received'`;
  assert.deepEqual([...movements], [{ delta: 7, stock_after: 8, ref_id: id }]);
  console.log("stock receipt replay returns the original ID and adds stock only once");
}

async function orderState(sql, item) {
  const [state] = await sql`select stock,
    (select count(*)::int from public.orders where shop_id = ${item.shop}) as orders,
    (select count(*)::int from public.stock_movements where product_id = ${item.product}
      and reason = 'online_order') as movements,
    (select sum(line.unit_price)::int from public.order_items line
      join public.orders placed on placed.id = line.order_id where placed.shop_id = ${item.shop}) as unit_price,
    (select sum(total)::int from public.orders where shop_id = ${item.shop}) as order_total
    from public.products where id = ${item.product}`;
  return state;
}

async function testCheckoutPriceGuard(sql) {
  const item = await fixture(sql);
  await sql`update public.products set sale_price = 80 where id = ${item.product}`;

  await assert.rejects(purchase(sql, "online", item, { expectedUnitPrice: 100 }), {
    errno: "P0001",
    message: "PRICE_CHANGED",
  });
  assert.deepEqual(await orderState(sql, item), {
    stock: 1,
    orders: 0,
    movements: 0,
    unit_price: null,
    order_total: null,
  });

  const orderId = await purchase(sql, "online", item, { expectedUnitPrice: 80 });
  await sql`update public.products set sale_price = null where id = ${item.product}`;
  const replay = await purchase(sql, "online", item, { expectedUnitPrice: 80 });
  assert.equal(replay, orderId, "Replay resolves the existing order before checking today's price");
  assert.deepEqual(await orderState(sql, item), {
    stock: 0,
    orders: 1,
    movements: 1,
    unit_price: 80,
    order_total: 80,
  });
  console.log(
    "stale price leaves stock unchanged; confirmation and replay retain the quoted total",
  );
}

async function testConcurrentOrderReplay(sql) {
  const item = await fixture(sql);
  const winning = await competingPurchases(sql, item, "online", "online", 100);
  if (winning.contender.status === "rejected") throw winning.contender.reason;
  assert.equal(winning.contender.value, winning.id);
  assert.deepEqual(await orderState(sql, item), {
    stock: 0,
    orders: 1,
    movements: 1,
    unit_price: 100,
    order_total: 100,
  });
  console.log("simultaneous requests sharing a checkout key return one order and move stock once");
}

async function reproduceLegacyCheckoutGaps(sql) {
  const quoted = await fixture(sql);
  await sql`update public.products set sale_price = 80 where id = ${quoted.product}`;
  await purchase(sql, "online", quoted, { expectedUnitPrice: 100 });
  assert.equal((await orderState(sql, quoted)).unit_price, 80);

  const duplicate = await fixture(sql);
  const winning = await competingPurchases(sql, duplicate, "online", "online", 100);
  assert.equal(winning.contender.status, "rejected");
  assert.equal(winning.contender.reason.errno, "23505");
  assert.equal((await orderState(sql, duplicate)).orders, 1);
  console.log("tracked SQL reproduces stale-price acceptance and a concurrent duplicate-key error");
}

async function testCheckoutScopeAndCompatibility(sql) {
  const original = await fixture(sql);
  const another = await fixture(sql);
  const key = crypto.randomUUID();
  const order = await purchase(sql, "online", original, { key });
  assert.equal(await purchase(sql, "online", original, { key }), order);

  await assert.rejects(purchase(sql, "online", another, { account: original.customer, key }), {
    errno: "P0001",
    message: "IDEMPOTENCY_MISMATCH",
  });
  assert.equal((await orderState(sql, another)).stock, 1);
  const separateOrder = await purchase(sql, "online", another, { key });
  assert.notEqual(separateOrder, order);
  assert.equal((await orderState(sql, another)).order_total, 100);
  console.log("legacy payloads work and replay is scoped to the original account and shop");
}

const parent = await realpath(tmpdir());
const directory = await realpath(await mkdtemp(join(parent, "bago-pg-test-")));
assert.equal(
  dirname(directory),
  parent,
  "Disposable cluster must be inside the temporary directory",
);
const data = join(directory, "data");
let sql;

try {
  postgresCommand(
    "initdb",
    "-D",
    data,
    "-U",
    "bago_test",
    "-A",
    "trust",
    "--locale=C",
    "-E",
    "UTF8",
  );
  const port = await localPort();
  const clusterName = `bago_${crypto.randomUUID().replaceAll("-", "")}`;
  postgresCommand(
    "pg_ctl",
    "start",
    "-w",
    "-t",
    "20",
    "-D",
    data,
    "-l",
    join(directory, "postgres.log"),
    "-o",
    `-h 127.0.0.1 -p ${port} -c cluster_name=${clusterName} -c fsync=off -c wal_level=logical`,
  );
  sql = new SQL(`postgres://bago_test@127.0.0.1:${port}/postgres?sslmode=disable`, { max: 3 });
  const [{ cluster_name: actualCluster }] = await sql`show cluster_name`;
  assert.equal(
    actualCluster,
    clusterName,
    "Refusing to write to a cluster not created by this run",
  );
  await bootstrap(sql);
  const home = process.argv.includes("--home-feed");
  if (home) {
    const { testMobileHome } = await import("./mobile-home.mjs");
    await testMobileHome(sql, await fixture(sql));
  } else await testAdminCancellation(sql);
  if (!home && !process.argv.includes("--admin-cancellation")) {
    await testLastUnit(sql, "pos");
    await testLastUnit(sql, "online");
    await testStockReceiptReplay(sql);
    await reproduceLegacyCheckoutGaps(sql);
    const pendingCheckout = fileURLToPath(
      new URL("../pending/checkout-price-and-replay.sql", import.meta.url),
    );
    await sql.unsafe(await readFile(pendingCheckout, "utf8"));
    await testConcurrentOrderReplay(sql);
    await testCheckoutPriceGuard(sql);
    await testCheckoutScopeAndCompatibility(sql);
  }
} finally {
  await sql?.close({ timeout: 3 });
  if (
    await access(join(data, "postmaster.pid")).then(
      () => true,
      () => false,
    )
  ) {
    postgresCommand("pg_ctl", "stop", "-w", "-t", "20", "-m", "fast", "-D", data);
  }
  await rm(directory, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
}
