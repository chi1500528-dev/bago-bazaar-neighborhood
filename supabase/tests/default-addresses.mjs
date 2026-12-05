import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const fixtureAddress = "Synthetic fixture address";

async function createAccounts(sql, count) {
  const ids = Array.from({ length: count }, () => crypto.randomUUID());
  for (const id of ids) await sql`insert into auth.users (id) values (${id})`;
  return ids;
}

async function addressWrite(sql, account, write, hooks = {}) {
  return sql.begin(async (tx) => {
    await tx`set local role authenticated`;
    await tx`set local statement_timeout = '8s'`;
    await tx`select set_config('request.jwt.claim.sub', ${account ?? ""}, true)`;
    const [{ pid }] = await tx`select pg_backend_pid() as pid`;
    hooks.onStart?.(pid);
    const id = await write(tx);
    await hooks.beforeCommit?.(id, pid);
    return id;
  });
}

async function save(
  tx,
  { id = null, action = "first", label = "Fixture", address = fixtureAddress } = {},
) {
  const [{ saved }] = await tx`select public.save_customer_address(
    ${id}::uuid, ${label}, 'Fixture recipient', '0912345678', null::uuid, ${address}, ${action}
  )::text as saved`;
  return saved;
}

async function selectDefault(tx, id) {
  await tx`select public.set_default_address(${id}::uuid)`;
  return id;
}

async function legacyInsert(tx, owner, isDefault = true, created = "2026-01-01T00:00:00Z") {
  const [{ id }] = await tx`insert into public.addresses
      (user_id, recipient_name, phone, address, is_default, created_at)
    values (${owner}, 'Fixture recipient', '0912345678', ${fixtureAddress}, ${isDefault}, ${created}::timestamptz)
    returning id::text`;
  return id;
}

async function defaults(sql, account) {
  const rows =
    await sql`select id::text from public.addresses where user_id = ${account} and is_default`;
  return rows.map(({ id }) => id);
}

export async function testDefaultAddresses(sql, competingTransactions, commitOrder) {
  const [duplicates, other, empty, racer, legacy, first, rollback] = await createAccounts(sql, 7);
  const original = await legacyInsert(sql, duplicates);
  const newestA = await legacyInsert(sql, duplicates, true, "2026-02-01T00:00:00Z");
  const newestB = await legacyInsert(sql, duplicates, true, "2026-02-01T00:00:00Z");
  const winner = [newestA, newestB].sort().at(-1);
  await legacyInsert(sql, duplicates, false, "2026-03-01T00:00:00Z");
  const unaffected = await legacyInsert(sql, other);
  await legacyInsert(sql, empty, false);
  assert.equal((await defaults(sql, duplicates)).length, 3);

  const draft = await readFile(
    new URL("../pending/set-default-address.sql", import.meta.url),
    "utf8",
  );
  await assert.rejects(
    sql.begin(async (tx) => {
      await tx.unsafe(draft).simple();
      assert.deepEqual(await defaults(tx, duplicates), [winner]);
      throw new Error("Abort address migration fixture");
    }),
    /Abort address migration fixture/,
  );
  const [{ address_index, address_rpc }] = await sql`select
    to_regclass('public.addresses_one_default_per_user')::text as address_index,
    to_regprocedure('public.set_default_address(uuid)')::text as address_rpc`;
  assert.deepEqual([address_index, address_rpc], [null, null]);
  assert.equal((await defaults(sql, duplicates)).length, 3);

  await sql.begin(async (tx) => tx.unsafe(draft).simple());
  assert.deepEqual(await defaults(sql, duplicates), [winner]);
  assert.deepEqual(await defaults(sql, other), [unaffected]);
  assert.deepEqual(await defaults(sql, empty), []);
  const [{ total, unchanged }] = await sql`select count(*)::int as total,
    bool_and(address = ${fixtureAddress}) as unchanged from public.addresses where user_id = ${duplicates}`;
  assert.deepEqual({ total, unchanged }, { total: 4, unchanged: true });
  await addressWrite(sql, duplicates, (tx) => selectDefault(tx, original));
  assert.deepEqual(await defaults(sql, duplicates), [original]);
  console.log(
    "Duplicate cleanup keeps the newest default with a stable tie-break and preserves every address",
  );

  const firstAddress = await addressWrite(sql, racer, (tx) => save(tx));
  const targetA = await addressWrite(sql, racer, (tx) => save(tx));
  const targetB = await addressWrite(sql, racer, (tx) => save(tx));
  const selections = await competingTransactions(
    sql,
    (hooks) =>
      addressWrite(sql, racer, (tx) => selectDefault(tx, targetA), {
        ...hooks,
        beforeCommit: async (id, pid) => {
          assert.deepEqual(await defaults(sql, racer), [firstAddress]);
          await hooks.beforeCommit(id, pid);
        },
      }),
    (hooks) => addressWrite(sql, racer, (tx) => selectDefault(tx, targetB), hooks),
  );
  assert.deepEqual(selections.results, [{ status: "fulfilled", value: targetB }]);
  assert.deepEqual(await defaults(sql, racer), [targetB]);
  // Saving an edit without changing the checkbox must preserve the live selection.
  await addressWrite(sql, racer, (tx) =>
    save(tx, { id: targetA, action: "keep", label: "Edited" }),
  );
  assert.deepEqual(await defaults(sql, racer), [targetB]);
  await addressWrite(sql, racer, (tx) => save(tx, { id: targetB, action: "clear" }));
  await addressWrite(sql, racer, (tx) => save(tx));
  assert.deepEqual(await defaults(sql, racer), []);
  await addressWrite(sql, racer, (tx) => selectDefault(tx, targetB));
  console.log(
    "Concurrent selections serialize, readers see the committed default, and unchanged edits keep it",
  );

  const fresh = await competingTransactions(
    sql,
    (hooks) => addressWrite(sql, first, (tx) => save(tx), hooks),
    (hooks) => addressWrite(sql, first, (tx) => save(tx), hooks),
  );
  assert.equal(fresh.results[0].status, "fulfilled");
  assert.notEqual(fresh.results[0].value, fresh.id);
  assert.deepEqual(await defaults(sql, first), [fresh.id]);
  console.log("Concurrent first-address saves both succeed; only the first address is default");

  const legacyRace = await competingTransactions(
    sql,
    (hooks) => addressWrite(sql, legacy, (tx) => legacyInsert(tx, legacy), hooks),
    (hooks) => addressWrite(sql, legacy, (tx) => legacyInsert(tx, legacy), hooks),
  );
  assert.equal(legacyRace.results[0].status, "rejected");
  assert.equal(legacyRace.results[0].reason.errno, "23505");
  assert.deepEqual(await defaults(sql, legacy), [legacyRace.id]);
  const modernWins = await competingTransactions(
    sql,
    (hooks) => addressWrite(sql, racer, (tx) => selectDefault(tx, targetA), hooks),
    (hooks) => addressWrite(sql, racer, (tx) => legacyInsert(tx, racer), hooks),
  );
  assert.equal(modernWins.results[0].status, "rejected");
  assert.equal(modernWins.results[0].reason.errno, "23505");
  assert.deepEqual(await defaults(sql, racer), [targetA]);
  await assert.rejects(
    addressWrite(
      sql,
      racer,
      (tx) => tx`update public.addresses
    set is_default = true where id = ${targetB}`,
    ),
    { errno: "23505" },
  );
  await addressWrite(sql, racer, (tx) => legacyInsert(tx, racer, false));
  assert.deepEqual(await defaults(sql, racer), [targetA]);
  console.log("Legacy direct writes cannot create a second default, even during an RPC change");

  const [{ anon_select, anon_save, auth_select, auth_save }] = await sql`select
    has_function_privilege('anon','public.set_default_address(uuid)','execute') as anon_select,
    has_function_privilege('anon','public.save_customer_address(uuid,text,text,text,uuid,text,text)','execute') as anon_save,
    has_function_privilege('authenticated','public.set_default_address(uuid)','execute') as auth_select,
    has_function_privilege('authenticated','public.save_customer_address(uuid,text,text,text,uuid,text,text)','execute') as auth_save`;
  assert.deepEqual([anon_select, anon_save, auth_select, auth_save], [false, false, true, true]);
  await assert.rejects(
    addressWrite(sql, null, (tx) => selectDefault(tx, unaffected)),
    /AUTH_REQUIRED/,
  );
  await assert.rejects(
    addressWrite(sql, racer, (tx) => selectDefault(tx, unaffected)),
    /ADDRESS_NOT_FOUND/,
  );
  await assert.rejects(
    addressWrite(sql, racer, (tx) => save(tx, { id: unaffected, action: "select" })),
    /ADDRESS_NOT_FOUND/,
  );
  assert.deepEqual(await defaults(sql, other), [unaffected]);

  const previous = await addressWrite(sql, rollback, (tx) => save(tx));
  const failing = await addressWrite(sql, rollback, (tx) =>
    save(tx, { label: "Reject promotion" }),
  );
  await sql
    .unsafe(
      `create function public.fixture_reject_promotion() returns trigger language plpgsql as $$
    begin if new.is_default and new.label = 'Reject promotion' then raise exception 'FIXTURE_PROMOTION_FAILED'; end if;
    return new; end; $$;
    create trigger fixture_reject_promotion before update on public.addresses
      for each row execute function public.fixture_reject_promotion();`,
    )
    .simple();
  try {
    await assert.rejects(
      addressWrite(sql, rollback, (tx) =>
        save(tx, {
          id: failing,
          action: "select",
          label: "Reject promotion",
          address: "Unsaved edit",
        }),
      ),
      /FIXTURE_PROMOTION_FAILED/,
    );
  } finally {
    await sql
      .unsafe(
        `drop trigger fixture_reject_promotion on public.addresses;
      drop function public.fixture_reject_promotion();`,
      )
      .simple();
  }
  assert.deepEqual(await defaults(sql, rollback), [previous]);
  const [{ address }] = await sql`select address from public.addresses where id = ${failing}`;
  assert.equal(address, fixtureAddress);
  console.log("Account scope is enforced, and a failed promotion rolls back the full address edit");

  const { account, id } = await commitOrder();
  await assert.rejects(
    addressWrite(sql, account, (tx) => save(tx, { address: null })),
    {
      errno: "23502",
    },
  );
  const [order] =
    await sql`select total, status, (select count(*)::int from public.order_items where order_id = ${id}) as items
    from public.orders where id = ${id} and customer_id = ${account}`;
  assert.deepEqual(order, { total: 100, status: "pending", items: 1 });
  assert.deepEqual(await defaults(sql, account), []);
  console.log("A failed post-checkout address save leaves the committed order and its line intact");
}
