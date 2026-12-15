import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

export async function testMobileHome(sql, { owner, customer, admin, shop }) {
  const migration = async (name) =>
    sql
      .unsafe(await readFile(new URL("../pending/" + name + ".sql", import.meta.url), "utf8"))
      .simple();
  await sql
    .unsafe(
      "alter table storage.objects add column metadata jsonb; grant usage on schema storage to anon,authenticated; grant select,insert on storage.objects to anon,authenticated;",
    )
    .simple();
  await sql`insert into public.promotions(title_my,title_en) values ('old','old')`;

  const as = (id, fn) =>
    sql.begin(async (tx) => {
      await tx`set local role authenticated`;
      await tx`select set_config('request.jwt.claim.sub',${id},true)`;
      return fn(tx);
    });
  // Reproduce the e44eeec promotion query before and after stage 1.
  const legacyQuery = (tx) =>
    tx`SELECT * FROM promotions WHERE is_active
    AND starts_at <= now() AND (ends_at IS NULL OR ends_at > now())
    ORDER BY sort,id LIMIT 6`.simple();
  // The API returns JSON. A raw prepared SELECT * has a different result type after DDL.
  const legacyJson = (tx) =>
    tx`select to_jsonb(p) as promo from (select * from promotions where is_active and starts_at <= now() and (ends_at is null or ends_at > now()) order by sort,id limit 6) p`;
  const guest = (fn) =>
    sql.begin(async (tx) => {
      await tx`set local role anon`;
      return fn(tx);
    });
  const legacy = async () => {
    const json = await guest(legacyJson);
    assert.deepEqual(
      json.map((r) => r.promo.title_en),
      ["old"],
    );
    for (const rows of [await guest(legacyQuery), await as(customer, legacyQuery)]) {
      assert.deepEqual(
        rows.map((r) => r.title_en),
        ["old"],
      );
      assert.ok(rows.every((r) => !r.is_home_banner));
    }
  };
  await legacy();
  await migration("mobile-home");
  await legacy();
  // Plan only. Never execute the approved banner insert.
  const activation = await readFile(
    new URL("../pending/mobile-home.activate.sql", import.meta.url),
    "utf8",
  );
  const insert = activation.match(/insert into public\.promotions[^;]+;/i)[0];
  await sql.unsafe("EXPLAIN " + insert).simple();
  assert.equal((await sql`select * from promotions where is_home_banner`).length, 0);
  console.log(
    "Guest and signed-in legacy promotion queries unchanged, activation INSERT plan valid",
  );
  const follow = (id, user = id) =>
    as(id, (tx) => tx`insert into shop_follows values(${user},${shop}) returning shop_id`);
  const list = (id) => as(id, (tx) => tx`select * from shop_follows`);
  const unfollow = (id) => as(id, (tx) => tx`delete from shop_follows returning shop_id`);
  await assert.rejects(follow(customer, owner), /row-level security/);
  await assert.rejects(
    guest((tx) => tx`select * from shop_follows`),
    /permission denied/,
  );
  await follow(customer);
  await assert.rejects(
    as(owner, (tx) => tx`update shop_follows set user_id=auth.uid()`),
    /permission denied/,
  );
  await assert.rejects(follow(customer), /duplicate key/);
  assert.equal((await list(customer)).length, 1);
  assert.equal((await list(owner)).length, 0);
  assert.equal((await unfollow(owner)).length, 0);
  await as(admin, (tx) => tx`update shops set is_active=false where id=${shop}`);
  assert.equal((await list(customer)).length, 0);
  await assert.rejects(follow(owner), /row-level security/);
  await as(admin, (tx) => tx`update shops set is_active=true where id=${shop}`);
  assert.equal((await unfollow(customer)).length, 1);
  assert.equal((await list(customer)).length, 0);
  const [rights] =
    await sql`select has_table_privilege('anon','shop_follows','SELECT') or has_table_privilege('authenticated','shop_follows','TRUNCATE') as unsafe`;
  assert.equal(rights.unsafe, false);
  console.log(
    "follow persistence, uniqueness, account isolation, visibility, unfollow and grants passed",
  );
  const upload = (id, path, size = 100, mimetype = "image/webp") =>
    as(
      id,
      (tx) =>
        tx`insert into storage.objects values('media',${path},jsonb_build_object('size',${size}::int,'mimetype',${mimetype}::text))`,
    );
  const path = (id) => "home-banners/" + id + "/" + crypto.randomUUID() + ".webp";
  await assert.rejects(
    guest((tx) => tx`insert into storage.objects values('media',${path(admin)},null)`),
    /permission denied|row-level security/,
  );
  await assert.rejects(upload(customer, path(customer)), /row-level security/);
  const a = path(admin),
    b = path(admin);
  await assert.rejects(upload(owner, path(owner)), /row-level security/);
  await assert.rejects(upload(admin, path(customer)), /row-level security/);
  await assert.rejects(upload(admin, a, 5242881), /row-level security/);
  await assert.rejects(upload(admin, a, 0), /row-level security/);
  await assert.rejects(upload(admin, a, 10, "text/plain"), /row-level security/);
  await upload(admin, a, 5242880);
  await upload(admin, b);
  await as(
    admin,
    (tx) => tx`insert into promotions(title_my,title_en,is_home_banner,is_active,image_url)
    values ('test','test',true,false,${a})`,
  );
  const update = (id, name) =>
    as(
      id,
      (tx) =>
        tx`update promotions set image_url=${name},title_en='Updated',subtitle_my='CTA' where is_home_banner returning id`,
    );
  assert.equal((await update(customer, a)).length, 0);
  assert.equal((await update(admin, a)).length, 1);
  await assert.rejects(update(admin, "invalid"), /home_banner_image/);
  assert.equal((await update(admin, b)).length, 1);
  await follow(customer);
  await migration("mobile-home.rollback");
  await legacy();
  assert.equal((await list(customer)).length, 1);
  assert.equal((await list(owner)).length, 0);
  assert.equal(
    (await sql`select * from promotions where is_home_banner and not is_active`).length,
    1,
  );
  assert.equal(
    (await as(customer, (tx) => tx`select * from promotions where is_home_banner`)).length,
    0,
  );
  await as(admin, (tx) => tx`delete from promotions where is_home_banner`);
  assert.equal((await sql`select * from storage.objects`).length, 2);
  await migration("mobile-home.rollback");
  assert.equal((await sql`select * from promotions where title_en='old'`).length, 1);
  console.log(
    "admin-only upload policy, replacement, validation, edit, inactive banner, removal, media preservation and rollback passed",
  );
}
