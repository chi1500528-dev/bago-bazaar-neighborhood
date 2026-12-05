-- Review only. This additive RPC is outside the migrations directory.
-- Existing manual stock adjustments and CSV clients keep their current contract.
create or replace function public.adjust_import_stock(
  p_shop_id uuid, p_product_id uuid, p_expected_count integer, p_new_count integer,
  p_note text, p_idempotency_key text
)
returns uuid
language plpgsql security definer set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_product public.products%rowtype;
  v_adjustment public.stock_adjustments%rowtype;
  v_note text := nullif(btrim(p_note), '');
  v_id uuid;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_shop_id is null or not (public.is_shop_owner(p_shop_id) or public.has_role(v_uid, 'admin')) then
    raise exception 'FORBIDDEN';
  end if;
  if p_idempotency_key is null or length(p_idempotency_key) not between 8 and 100 then
    raise exception 'INVALID_KEY';
  end if;
  if p_expected_count is null or p_expected_count < 0
    or p_new_count is null or p_new_count not between 0 and 999999 then
    raise exception 'INVALID_QUANTITY';
  end if;
  if length(v_note) > 200 then raise exception 'INVALID_NOTE'; end if;

  -- All CSV calls take the shop/key lock before the single product lock.
  -- POS, online checkout, and manual adjustments share the product row lock.
  perform pg_advisory_xact_lock(hashtextextended('csv-adjust:' || p_shop_id::text || ':' || p_idempotency_key, 0));
  select * into v_product from public.products
    where id = p_product_id and shop_id = p_shop_id for update;
  if not (public.is_shop_owner(p_shop_id) or public.has_role(v_uid, 'admin')) then
    raise exception 'FORBIDDEN';
  end if;
  select * into v_adjustment from public.stock_adjustments
    where shop_id = p_shop_id and idempotency_key = p_idempotency_key;

  if v_adjustment.id is null then
    if v_product.id is null then raise exception 'NOT_FOUND'; end if;
    if v_product.stock <> p_expected_count then raise exception 'STOCK_CONFLICT'; end if;
    if v_product.stock = p_new_count then raise exception 'NO_CHANGE'; end if;

    -- A legacy adjust_stock caller can still race on this shop/key for a
    -- different product. The shared unique constraint is the final arbiter.
    insert into public.stock_adjustments (
      shop_id, product_id, product_name, old_count, new_count, reason, note, idempotency_key, created_by
    ) values (
      p_shop_id, v_product.id, v_product.name, v_product.stock, p_new_count, 'import', v_note,
      p_idempotency_key, v_uid
    ) on conflict (shop_id, idempotency_key) do nothing returning id into v_id;
    if v_id is not null then
      perform set_config('bm.stock_reason', 'stock_adjusted', true);
      perform set_config('bm.stock_ref', v_id::text, true);
      perform set_config('bm.stock_note', 'import' || coalesce(': ' || v_note, ''), true);
      update public.products set stock = p_new_count where id = v_product.id;
      perform set_config('bm.stock_reason', '', true);
      perform set_config('bm.stock_ref', '', true);
      perform set_config('bm.stock_note', '', true);
      return v_id;
    end if;
    select * into v_adjustment from public.stock_adjustments
      where shop_id = p_shop_id and idempotency_key = p_idempotency_key;
  end if;

  -- The original expected count is the recorded old_count, since it was
  -- checked under the row lock. A replay never compares against today's stock.
  if v_adjustment.id is null or v_adjustment.product_id is null
    or row(v_adjustment.product_id, v_adjustment.created_by, v_adjustment.old_count,
           v_adjustment.new_count, v_adjustment.reason, v_adjustment.note)
       is distinct from row(p_product_id, v_uid, p_expected_count, p_new_count, 'import'::text, v_note) then
    raise exception 'IDEMPOTENCY_MISMATCH';
  end if;
  return v_adjustment.id;
end;
$function$;

revoke all on function public.adjust_import_stock(uuid, uuid, integer, integer, text, text) from public, anon;
grant execute on function public.adjust_import_stock(uuid, uuid, integer, integer, text, text) to authenticated;
