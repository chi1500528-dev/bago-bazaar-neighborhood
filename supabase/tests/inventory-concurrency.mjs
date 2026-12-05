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
import { testDefaultAddresses } from "./default-addresses.mjs";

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
  const items = JSON.stringify(hooks.items ?? [line]);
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
            ${hooks.method ?? "pickup"}::public.delivery_method,
            ${hooks.recipient ?? "Fixture customer"}, ${hooks.phone ?? "123456"},
            ${hooks.township ?? null}::uuid, ${hooks.address ?? null}::text,
            ${hooks.note ?? null}::text, ${key})::text as id`;
    assert.ok(id, `${kind} returned a transaction ID`);
    await hooks.beforeCommit?.(id, pid);
    return id;
  });
}

function adjustImport(sql, item, hooks = {}) {
  const account = hooks.account === undefined ? item.owner : hooks.account;
  const product = hooks.product ?? item.product;
  const shop = hooks.shop ?? item.shop;
  const expectedCount = hooks.expectedCount === undefined ? 1 : hooks.expectedCount;
  const newCount = hooks.newCount ?? 0;
  const note = hooks.note ?? "Inventory fixture CSV";
  const key = hooks.key ?? `inventory-csv-${item.product}`;
  return sql.begin(async (tx) => {
    await tx`set local role authenticated`;
    await tx`set local statement_timeout = '8s'`;
    await tx`select set_config('request.jwt.claim.sub', ${account ?? ""}, true)`;
    const [{ pid }] = await tx`select pg_backend_pid() as pid`;
    hooks.onStart?.(pid);
    const [{ id }] = hooks.legacy
      ? await tx`select public.adjust_stock(${product}::uuid, ${newCount}::int,
          ${hooks.reason ?? "import"}, ${note}, ${key})::text as id`
      : await tx`select public.adjust_import_stock(${shop}::uuid, ${product}::uuid,
          ${expectedCount}::int, ${newCount}::int, ${note}, ${key})::text as id`;
    assert.ok(id, "The adjustment returned an ID");
    await hooks.beforeCommit?.(id, pid);
    return id;
  });
}

async function waitForContention(sql, winner, contender) {
  const deadline = Date.now() + 4_000;
  while (Date.now() < deadline) {
    const [{ blocked }] = await sql`with recursive blockers(pid) as (
      select unnest(pg_blocking_pids(${contender}::int))
      union
      select unnest(pg_blocking_pids(pid)) from blockers
    ) select exists (select 1 from blockers where pid = ${winner}::int) as blocked`;
    if (blocked) return;
    await sleep(20);
  }
  assert.fail("The contender did not wait on the expected PostgreSQL session.");
}

async function competingPurchases(
  sql,
  item,
  winnerKind,
  contenderKind,
  expectedUnitPrice,
  contenderArgs,
) {
  const {
    id,
    results: [contender],
  } = await competingTransactions(
    sql,
    (hooks) => purchase(sql, winnerKind, item, { expectedUnitPrice, ...hooks }),
    (hooks) =>
      purchase(sql, contenderKind, item, { expectedUnitPrice, ...contenderArgs, ...hooks }),
  );
  return { id, contender };
}

async function competingTransactions(sql, runWinner, ...runContenders) {
  const winnerRan = Promise.withResolvers();
  const releaseWinner = Promise.withResolvers();

  const winner = runWinner({
    beforeCommit(id, pid) {
      winnerRan.resolve({ id, pid });
      return releaseWinner.promise;
    },
  });
  // Fail promptly if the RPC errors before reaching the commit barrier.
  const winning = await Promise.race([
    winnerRan.promise,
    winner.then(() => assert.fail("The first transaction did not reach the commit barrier")),
  ]);
  const contenders = runContenders.map((run) => {
    const started = Promise.withResolvers();
    const transaction = run({ onStart: started.resolve });
    return { started: started.promise, transaction };
  });
  const results = Promise.allSettled(contenders.map(({ transaction }) => transaction));
  const observed = Promise.allSettled(
    contenders.map(async ({ started, transaction }) => {
      const pid = await Promise.race([
        started,
        transaction.then(() => assert.fail("A contender did not start a transaction")),
      ]);
      assert.notEqual(pid, winning.pid, "Transactions use independent PostgreSQL sessions");
      // A contender can queue behind the other waiter on the same row.
      return pid;
    }),
  );
  const [contention] = await Promise.allSettled([
    (async () => {
      try {
        const started = await observed;
        const pids = started.map((entry) => {
          if (entry.status === "rejected") throw entry.reason;
          return entry.value;
        });
        assert.equal(
          new Set(pids).size,
          pids.length,
          "Contenders use distinct PostgreSQL sessions",
        );
        await Promise.all(pids.map((pid) => waitForContention(sql, winning.pid, pid)));
      } finally {
        releaseWinner.resolve();
        await winner;
      }
    })(),
    results,
  ]);
  if (contention.status === "rejected") throw contention.reason;
  return { id: winning.id, results: await results };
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

async function testLastUnit(sql, winnerKind, expectedUnitPrice) {
  const loserKind = winnerKind === "pos" ? "online" : "pos";
  const item = await fixture(sql);
  const winning = await competingPurchases(sql, item, winnerKind, loserKind, expectedUnitPrice);
  assert.equal(winning.contender.status, "rejected");
  assert.match(winning.contender.reason.message, /OUT_OF_STOCK/);

  assert.equal(await purchase(sql, winnerKind, item, { expectedUnitPrice }), winning.id);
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

async function testCheckoutPriceRace(sql) {
  const item = await fixture(sql);
  const priceWritten = Promise.withResolvers();
  const allowCommit = Promise.withResolvers();
  const started = Promise.withResolvers();
  const priceUpdate = sql.begin(async (tx) => {
    const [{ pid }] = await tx`select pg_backend_pid() as pid`;
    await tx`update public.products set sale_price = 80 where id = ${item.product}`;
    priceWritten.resolve(pid);
    await allowCommit.promise;
  });
  const writer = await Promise.race([priceWritten.promise, priceUpdate]);
  const order = purchase(sql, "online", item, { expectedUnitPrice: 100, onStart: started.resolve });
  try {
    const buyer = await Promise.race([started.promise, order]);
    await waitForContention(sql, writer, buyer);
  } finally {
    allowCommit.resolve();
    await priceUpdate;
  }
  await assert.rejects(order, { errno: "P0001", message: "PRICE_CHANGED" });
  const state = await orderState(sql, item);
  assert.equal(state.orders, 0);
  assert.equal(state.stock, 1);
  assert.equal(state.movements, 0);
  console.log("checkout waits for a concurrent price update and rejects the now-stale quote");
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

  const changed = await fixture(sql);
  const mismatch = await competingPurchases(sql, changed, "online", "online", 100, {
    note: "Changed note",
  });
  assert.equal(mismatch.contender.status, "rejected");
  assert.equal(mismatch.contender.reason.message, "IDEMPOTENCY_MISMATCH");
  assert.equal((await orderState(sql, changed)).orders, 1);
  assert.equal((await orderState(sql, changed)).movements, 1);
  console.log("same-key contender waits and rejects a changed payload without moving stock");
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

async function testCheckoutScopeAndCompatibility(sql, legacy, legacyId) {
  assert.equal(await purchase(sql, "online", legacy), legacyId);
  await assert.rejects(purchase(sql, "online", legacy, { expectedUnitPrice: 99 }), {
    errno: "P0001",
    message: "IDEMPOTENCY_MISMATCH",
  });
  await assert.rejects(purchase(sql, "online", legacy, { note: "changed" }), {
    errno: "P0001",
    message: "IDEMPOTENCY_MISMATCH",
  });
  const original = await fixture(sql);
  const another = await fixture(sql);
  const key = crypto.randomUUID();
  await assert.rejects(purchase(sql, "online", original, { key }), /PRICE_CHANGED/);
  assert.equal((await orderState(sql, original)).orders, 0);
  const quoted = { key, expectedUnitPrice: 100 };
  const order = await purchase(sql, "online", original, quoted);
  assert.equal(await purchase(sql, "online", original, quoted), order);

  await assert.rejects(
    purchase(sql, "online", another, { ...quoted, account: original.customer }),
    {
      errno: "P0001",
      message: "IDEMPOTENCY_MISMATCH",
    },
  );
  assert.equal((await orderState(sql, another)).stock, 1);
  const separateOrder = await purchase(sql, "online", another, quoted);
  assert.notEqual(separateOrder, order);
  assert.equal((await orderState(sql, another)).order_total, 100);
  console.log(
    "matching legacy replays work, unquoted new orders fail, and keys are customer-scoped",
  );
}

async function addProduct(sql, shop) {
  const product = crypto.randomUUID();
  await sql`insert into public.products (id, shop_id, name, price, stock)
    values (${product}, ${shop}, 'Second item', 100, 1)`;
  return product;
}

async function testCheckoutPayload(sql) {
  const item = await fixture(sql);
  const second = await addProduct(sql, item.shop);
  const line = { product_id: item.product, quantity: 1, expected_unit_price: 100 };
  const other = { ...line, product_id: second };
  const original = { items: [line, other], note: "Pickup before noon" };
  const id = await purchase(sql, "online", item, original);
  await sql`update public.products set sale_price = 80 where shop_id = ${item.shop}`;
  assert.equal(
    await purchase(sql, "online", item, {
      items: [other, { ...line, product_id: item.product.toUpperCase() }],
      recipient: " Fixture customer ",
      note: " Pickup before noon ",
    }),
    id,
  );
  const changes = [
    { items: [line] },
    { items: [line, { ...other, product_id: crypto.randomUUID() }] },
    { items: [{ ...line, quantity: 2 }, other] },
    { items: [{ ...line, expected_unit_price: 80 }, other] },
    { items: [{ product_id: line.product_id, quantity: 1 }, other] },
    { method: "delivery" },
    { recipient: "Another customer" },
    { phone: "654321" },
    { township: crypto.randomUUID() },
    { address: "Changed address" },
    { note: "Pickup after noon" },
  ];
  for (const change of changes) {
    await assert.rejects(purchase(sql, "online", item, { ...original, ...change }), {
      errno: "P0001",
      message: "IDEMPOTENCY_MISMATCH",
    });
  }
  const state = await orderState(sql, item);
  assert.equal(state.orders, 1);
  assert.equal(state.order_total, 200);
  assert.equal(state.movements, 1);
  const [{ movements }] = await sql`select count(*)::int as movements
      from public.stock_movements where ref_id = ${id}`;
  assert.equal(movements, 2);
  // Retaining the digest permits exact recovery even if a later product
  // deletion clears the product reference on the saved order line.
  await sql`delete from public.products where id = ${second}`;
  assert.equal(await purchase(sql, "online", item, original), id);
  console.log(
    "material payload changes are rejected; normalized matching requests replay the saved order",
  );
}

async function testCheckoutAtomicity(sql) {
  const item = await fixture(sql);
  const second = await addProduct(sql, item.shop);
  const first = { product_id: item.product, quantity: 1, expected_unit_price: 100 };
  const other = { ...first, product_id: second };
  await assert.rejects(purchase(sql, "online", item, { items: [first, first] }), /INVALID_ITEMS/);
  await assert.rejects(purchase(sql, "online", item, { items: [] }), /INVALID_ITEMS/);
  await assert.rejects(
    purchase(sql, "online", item, {
      items: [first, { ...other, expected_unit_price: 99 }],
    }),
    /PRICE_CHANGED/,
  );

  // Fail the last write after order lines, movements, cost snapshots, and
  // replay metadata would have been inserted in the same transaction.
  await sql
    .unsafe(
      `create function public.fixture_reject_checkout() returns trigger
    language plpgsql as $$ begin raise exception 'FIXTURE_WRITE_FAILURE'; end; $$;
    create trigger fixture_reject_checkout before insert on public.order_status_history
    for each row execute function public.fixture_reject_checkout();`,
    )
    .simple();
  try {
    await assert.rejects(
      purchase(sql, "online", item, { items: [first, other] }),
      /FIXTURE_WRITE_FAILURE/,
    );
  } finally {
    await sql
      .unsafe(
        `drop trigger fixture_reject_checkout on public.order_status_history;
      drop function public.fixture_reject_checkout();`,
      )
      .simple();
  }
  const [state] = await sql`select
    (select sum(stock)::int from public.products where shop_id = ${item.shop}) as stock,
    (select count(*)::int from public.orders where shop_id = ${item.shop}) as orders,
    (select count(*)::int from public.stock_movements where shop_id = ${item.shop} and reason = 'online_order') as movements,
    (select count(*)::int from public.sale_line_costs where shop_id = ${item.shop}) as snapshots`;
  assert.deepEqual(state, { stock: 2, orders: 0, movements: 0, snapshots: 0 });
  await purchase(sql, "online", item, { items: [first, other] });
  console.log(
    "a stale line or post-write failure leaves no order, stock change, cost snapshot, or blocked key",
  );
}

async function testCheckoutPrivileges(sql) {
  const [{ anon_rpc, customer_rpc, customer_schema, customer_table }] = await sql`select
    has_function_privilege('anon', 'public.place_order(uuid,jsonb,public.delivery_method,text,text,uuid,text,text,text)', 'execute') as anon_rpc,
    has_function_privilege('authenticated', 'public.place_order(uuid,jsonb,public.delivery_method,text,text,uuid,text,text,text)', 'execute') as customer_rpc,
    has_schema_privilege('authenticated', 'checkout_private', 'usage') as customer_schema,
    has_table_privilege('authenticated', 'checkout_private.order_requests', 'select,insert') as customer_table`;
  assert.deepEqual(
    { anon_rpc, customer_rpc, customer_schema, customer_table },
    {
      anon_rpc: false,
      customer_rpc: true,
      customer_schema: false,
      customer_table: false,
    },
  );
  console.log("checkout is authenticated-only, and replay metadata is private");
}

async function importState(sql, item) {
  const [{ stock }] = await sql`select stock from public.products where id = ${item.product}`;
  const adjustments = await sql`select id::text, old_count, new_count from public.stock_adjustments
    where product_id = ${item.product}`;
  const movements = await sql`select delta, stock_after, reason, ref_type, ref_id::text, note
    from public.stock_movements where product_id = ${item.product} and reason <> 'new_product'
    order by stock_after desc, reason`;
  return { stock, adjustments: [...adjustments], movements: [...movements] };
}

async function reproduceLegacyCsvRace(sql) {
  const item = await fixture(sql);
  // Model the earlier browser read with a fixture snapshot. The disposable
  // cluster lacks the hosted grants for helpers used by the product policies.
  const [{ stock: observedStock }] =
    await sql`select stock from public.products where id = ${item.product}`;
  assert.equal(observedStock, 1);
  const {
    results: [legacy],
  } = await competingTransactions(
    sql,
    (hooks) => purchase(sql, "pos", item, hooks),
    (hooks) => adjustImport(sql, item, { ...hooks, legacy: true, newCount: 4 }),
  );
  assert.equal(legacy.status, "fulfilled");
  const state = await importState(sql, item);
  assert.equal(state.stock, 4);
  assert.deepEqual(state.adjustments, [{ id: legacy.value, old_count: 0, new_count: 4 }]);
  console.log("legacy CSV reproduces the stale-count overwrite after a POS sale");
}

async function testImportStockRaces(sql) {
  for (const kind of ["pos", "online"]) {
    const item = await fixture(sql);
    const {
      id,
      results: [csv],
    } = await competingTransactions(
      sql,
      (hooks) => purchase(sql, kind, item, { ...hooks, expectedUnitPrice: 100 }),
      (hooks) => adjustImport(sql, item, { ...hooks, newCount: 4 }),
    );
    assert.equal(csv.status, "rejected");
    assert.equal(csv.reason.message, "STOCK_CONFLICT");
    assert.deepEqual(await importState(sql, item), {
      stock: 0,
      adjustments: [],
      movements: [
        {
          delta: -1,
          stock_after: 0,
          reason: kind === "pos" ? "pos_sale" : "online_order",
          ref_type: kind === "pos" ? "pos_sale" : "order",
          ref_id: id,
          note: null,
        },
      ],
    });
    console.log(kind + " wins: CSV waits, detects changed stock, and leaves the purchase intact");
  }

  const item = await fixture(sql);
  const { id, results } = await competingTransactions(
    sql,
    (hooks) => adjustImport(sql, item, hooks),
    (hooks) => purchase(sql, "pos", item, hooks),
    (hooks) => purchase(sql, "online", item, { ...hooks, expectedUnitPrice: 100 }),
  );
  for (const result of results) {
    assert.equal(result.status, "rejected");
    assert.match(result.reason.message, /OUT_OF_STOCK/);
  }
  assert.deepEqual(await importState(sql, item), {
    stock: 0,
    adjustments: [{ id, old_count: 1, new_count: 0 }],
    movements: [
      {
        delta: -1,
        stock_after: 0,
        reason: "stock_adjusted",
        ref_type: "stock_adjustment",
        ref_id: id,
        note: "import: Inventory fixture CSV",
      },
    ],
  });
  const [purchases] = await sql`select
    (select count(*)::int from public.pos_sales where shop_id = ${item.shop}) as sales,
    (select count(*)::int from public.orders where shop_id = ${item.shop}) as orders`;
  assert.deepEqual(purchases, { sales: 0, orders: 0 });
  console.log(
    "CSV wins a three-session race: POS and online checkout wait and fail without writes",
  );
}

async function testImportStockReplay(sql) {
  const item = await fixture(sql);
  const other = await addProduct(sql, item.shop);
  const original = { newCount: 4 };
  const { id, results } = await competingTransactions(
    sql,
    (hooks) => adjustImport(sql, item, { ...original, ...hooks }),
    (hooks) => adjustImport(sql, item, { ...original, ...hooks }),
    (hooks) => adjustImport(sql, item, { ...original, ...hooks, product: other }),
  );
  assert.deepEqual(results[0], { status: "fulfilled", value: id });
  assert.equal(results[1].status, "rejected");
  assert.equal(results[1].reason.message, "IDEMPOTENCY_MISMATCH");
  await purchase(sql, "online", item, { expectedUnitPrice: 100 });
  assert.equal(await adjustImport(sql, item, { ...original, note: " Inventory fixture CSV " }), id);
  for (const changed of [
    { expectedCount: 3 },
    { newCount: 5 },
    { note: "Different CSV" },
    { account: item.admin },
  ]) {
    await assert.rejects(
      adjustImport(sql, item, { ...original, ...changed }),
      /IDEMPOTENCY_MISMATCH/,
    );
  }
  const state = await importState(sql, item);
  assert.equal(state.stock, 3);
  assert.deepEqual(state.adjustments, [{ id, old_count: 1, new_count: 4 }]);
  assert.deepEqual(
    state.movements.map(({ delta, reason }) => ({ delta, reason })),
    [
      { delta: 3, reason: "stock_adjusted" },
      { delta: -1, reason: "online_order" },
    ],
  );
  console.log(
    "same-key CSV retries resolve once, reject changed intent, and replay after later sales",
  );
}

async function testImportStockLegacyCompatibility(sql) {
  const item = await fixture(sql);
  const legacyId = await adjustImport(sql, item, { legacy: true, newCount: 4 });
  assert.equal(await adjustImport(sql, item, { newCount: 4 }), legacyId);
  await assert.rejects(
    adjustImport(sql, item, { newCount: 4, expectedCount: 3 }),
    /IDEMPOTENCY_MISMATCH/,
  );

  const other = await addProduct(sql, item.shop);
  const key = crypto.randomUUID();
  const {
    id,
    results: [csv],
  } = await competingTransactions(
    sql,
    (hooks) => adjustImport(sql, item, { ...hooks, key, legacy: true, reason: "damaged" }),
    (hooks) => adjustImport(sql, item, { ...hooks, key, product: other }),
  );
  assert.equal(csv.status, "rejected");
  assert.equal(csv.reason.message, "IDEMPOTENCY_MISMATCH");
  const [saved] = await sql`select id::text, reason from public.stock_adjustments
    where shop_id = ${item.shop} and idempotency_key = ${key}`;
  assert.deepEqual(saved, { id, reason: "damaged" });
  assert.deepEqual(await importState(sql, { ...item, product: other }), {
    stock: 1,
    adjustments: [],
    movements: [],
  });
  console.log(
    "legacy adjustments stay compatible; the unique key protects a race on another product",
  );
}

async function testImportStockAuthorizationAndRollback(sql) {
  const item = await fixture(sql);
  const other = await fixture(sql);
  const [{ anon_rpc, owner_rpc }] = await sql`select
    has_function_privilege('anon', 'public.adjust_import_stock(uuid,uuid,integer,integer,text,text)', 'execute') as anon_rpc,
    has_function_privilege('authenticated', 'public.adjust_import_stock(uuid,uuid,integer,integer,text,text)', 'execute') as owner_rpc`;
  assert.deepEqual({ anon_rpc, owner_rpc }, { anon_rpc: false, owner_rpc: true });
  await assert.rejects(adjustImport(sql, item, { account: null }), /AUTH_REQUIRED/);
  await assert.rejects(adjustImport(sql, item, { account: item.customer }), /FORBIDDEN/);
  await assert.rejects(adjustImport(sql, item, { account: other.owner }), /FORBIDDEN/);
  await assert.rejects(adjustImport(sql, item, { product: other.product }), /NOT_FOUND/);
  await assert.rejects(adjustImport(sql, item, { expectedCount: null }), /INVALID_QUANTITY/);
  await assert.rejects(adjustImport(sql, item, { newCount: 1 }), /NO_CHANGE/);

  await sql
    .unsafe(
      `create function public.fixture_reject_ledger() returns trigger
    language plpgsql as $$ begin raise exception 'FIXTURE_LEDGER_FAILURE'; end; $$;
    create trigger fixture_reject_ledger before insert on public.stock_movements
    for each row execute function public.fixture_reject_ledger();`,
    )
    .simple();
  try {
    await assert.rejects(adjustImport(sql, item), /FIXTURE_LEDGER_FAILURE/);
  } finally {
    await sql
      .unsafe(
        `drop trigger fixture_reject_ledger on public.stock_movements;
      drop function public.fixture_reject_ledger();`,
      )
      .simple();
  }
  assert.deepEqual(await importState(sql, item), { stock: 1, adjustments: [], movements: [] });
  const id = await adjustImport(sql, item, { account: item.admin });
  assert.equal(await adjustImport(sql, item, { account: item.admin }), id);
  await assert.rejects(adjustImport(sql, item, { account: item.customer }), /FORBIDDEN/);
  assert.notEqual(await adjustImport(sql, other, { key: `inventory-csv-${item.product}` }), id);
  console.log(
    "CSV uses the existing owner/admin boundary; ledger failure rolls back stock and frees the key",
  );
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
  sql = new SQL(`postgres://bago_test@127.0.0.1:${port}/postgres?sslmode=disable`, { max: 4 });
  const [{ cluster_name: actualCluster }] = await sql`show cluster_name`;
  assert.equal(
    actualCluster,
    clusterName,
    "Refusing to write to a cluster not created by this run",
  );
  await bootstrap(sql);
  if (process.argv.includes("--addresses")) {
    await testDefaultAddresses(sql, competingTransactions, async () => {
      const candidate = await readFile(
        new URL("../pending/checkout-price-and-replay.sql", import.meta.url),
        "utf8",
      );
      await sql.begin(async (tx) => tx.unsafe(candidate).simple());
      const item = await fixture(sql);
      return {
        account: item.customer,
        id: await purchase(sql, "online", item, { expectedUnitPrice: 100 }),
      };
    });
  } else if (process.argv.includes("--admin-cancellation")) {
    await testAdminCancellation(sql);
  } else {
    await testAdminCancellation(sql);
    await testLastUnit(sql, "pos");
    await testLastUnit(sql, "online");
    await testStockReceiptReplay(sql);
    await reproduceLegacyCheckoutGaps(sql);
    const legacy = await fixture(sql);
    const legacyId = await purchase(sql, "online", legacy);
    const pendingCheckout = fileURLToPath(
      new URL("../pending/checkout-price-and-replay.sql", import.meta.url),
    );
    await sql.begin(async (tx) => tx.unsafe(await readFile(pendingCheckout, "utf8")).simple());
    await testConcurrentOrderReplay(sql);
    await testCheckoutPriceGuard(sql);
    await testCheckoutPriceRace(sql);
    await testCheckoutScopeAndCompatibility(sql, legacy, legacyId);
    await testCheckoutPayload(sql);
    await testCheckoutAtomicity(sql);
    await testCheckoutPrivileges(sql);
    await testLastUnit(sql, "pos", 100);
    await testLastUnit(sql, "online", 100);
    await reproduceLegacyCsvRace(sql);
    const pendingImport = fileURLToPath(
      new URL("../pending/csv-atomic-stock-adjustment.sql", import.meta.url),
    );
    await sql.begin(async (tx) => tx.unsafe(await readFile(pendingImport, "utf8")).simple());
    await testImportStockRaces(sql);
    await testImportStockReplay(sql);
    await testImportStockLegacyCompatibility(sql);
    await testImportStockAuthorizationAndRollback(sql);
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
