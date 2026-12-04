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
  return { owner, customer, shop, product };
}

function purchase(sql, kind, item, hooks = {}) {
  const account = kind === "pos" ? item.owner : item.customer;
  const items = JSON.stringify([{ product_id: item.product, quantity: 1 }]);
  const key = `inventory-race-${item.product}-${kind}`;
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

async function testLastUnit(sql, winnerKind) {
  const loserKind = winnerKind === "pos" ? "online" : "pos";
  const item = await fixture(sql);
  const winnerRan = Promise.withResolvers();
  const contenderStarted = Promise.withResolvers();
  const releaseWinner = Promise.withResolvers();

  const winner = purchase(sql, winnerKind, item, {
    beforeCommit(id, pid) {
      winnerRan.resolve({ id, pid });
      return releaseWinner.promise;
    },
  });
  // Fail promptly if the RPC errors before reaching the commit barrier.
  const winning = await Promise.race([winnerRan.promise, winner.then(() => assert.fail())]);
  const loser = purchase(sql, loserKind, item, { onStart: contenderStarted.resolve });
  const rejected = assert.rejects(loser, /OUT_OF_STOCK/);
  try {
    const contender = await Promise.race([
      contenderStarted.promise,
      loser.then(() =>
        assert.fail("Contender committed before the purchase holding the last unit"),
      ),
    ]);
    assert.notEqual(contender, winning.pid, "Purchases use independent PostgreSQL sessions");
    await waitForContention(sql, winning.pid, contender);
  } finally {
    releaseWinner.resolve();
    await Promise.all([winner, rejected]);
  }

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
  await testLastUnit(sql, "pos");
  await testLastUnit(sql, "online");
  await testStockReceiptReplay(sql);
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
