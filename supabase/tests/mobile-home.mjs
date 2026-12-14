import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

export async function testMobileHome(sql, { owner, customer, admin, shop }) {
  const migration = async (name) =>
    sql
      .unsafe(await readFile(new URL("../pending/" + name + ".sql", import.meta.url), "utf8"))
      .simple();
  await sql
    .unsafe(
      "alter table storage.objects add column metadata jsonb; grant usage on schema storage to authenticated; grant select,insert on storage.objects to authenticated;",
    )
    .simple();
  await sql`insert into public.promotions(title_my,title_en) values ('old','old')`;
  await migration("mobile-home");
  const as = (id, fn) =>
    sql.begin(async (tx) => {
      await tx`set local role authenticated`;
      await tx`select set_config('request.jwt.claim.sub',${id},true)`;
      return fn(tx);
    });
  const follow = (id, user = id) =>
    as(id, (tx) => tx`insert into shop_follows values(${user},${shop}) returning shop_id`);
  const list = (id) => as(id, (tx) => tx`select * from shop_follows`);
  const unfollow = (id) => as(id, (tx) => tx`delete from shop_follows returning shop_id`);
  await assert.rejects(follow(customer, owner), /row-level security/);
  await follow(customer);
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
  const upload = (id, path) =>
    as(
      id,
      (tx) =>
        tx`insert into storage.objects values('media',${path},'{"size":100,"mimetype":"image/webp"}')`,
    );
  const path = (id) => "home-banners/" + id + "/" + crypto.randomUUID() + ".webp";
  await assert.rejects(upload(customer, path(customer)), /row-level security/);
  const a = path(admin),
    b = path(admin);
  await upload(admin, a);
  await upload(admin, b);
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
  await as(admin, (tx) => tx`update promotions set is_active=false where is_home_banner`);
  assert.equal(
    (await as(customer, (tx) => tx`select * from promotions where is_home_banner`)).length,
    0,
  );
  await as(admin, (tx) => tx`delete from promotions where is_home_banner`);
  assert.equal((await sql`select * from storage.objects`).length, 2);
  await migration("mobile-home.rollback");
  assert.equal((await sql`select * from promotions where title_en='old'`).length, 1);
  console.log(
    "admin-only upload policy, replacement, validation, edit, deactivation, removal, media preservation and rollback passed",
  );
}
