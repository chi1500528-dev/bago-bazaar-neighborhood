-- Review only. Keep outside the migrations directory until release approval.
-- Apply this file as one transaction. The private table stores a digest only,
-- keeping the replay mechanism out of the public API and order projections.
create schema if not exists checkout_private;
revoke all on schema checkout_private from public, anon, authenticated;
create table if not exists checkout_private.order_requests (
  order_id uuid primary key references public.orders(id) on delete cascade,
  request_hash bytea not null
);
alter table checkout_private.order_requests enable row level security;
revoke all on checkout_private.order_requests from public, anon, authenticated;

create or replace function public.place_order(
  p_shop_id uuid, p_items jsonb, p_method public.delivery_method, p_recipient_name text,
  p_phone text, p_township_id uuid, p_address text, p_note text, p_idempotency_key text
)
returns uuid language plpgsql security definer set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_recipient text := btrim(p_recipient_name);
  v_phone text := btrim(p_phone);
  v_address text := nullif(btrim(p_address), '');
  v_note text := nullif(btrim(p_note), '');
  v_existing public.orders%rowtype;
  v_shop public.shops%rowtype;
  v_prod public.products%rowtype;
  v_items jsonb := '[]'::jsonb;
  v_item jsonb;
  v_product_id uuid;
  v_qty int;
  v_expected int;
  v_price int;
  v_hash bytea;
  v_existing_hash bytea;
  v_subtotal bigint := 0;
  v_fee int := 0;
  v_order uuid;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_idempotency_key is null or length(p_idempotency_key) < 8 then raise exception 'INVALID_KEY'; end if;

  -- Serialize requests with the same customer/key before inspecting any replay.
  perform pg_advisory_xact_lock(hashtextextended('online:' || v_uid::text || ':' || p_idempotency_key, 0));
  select * into v_existing from public.orders
    where customer_id = v_uid and idempotency_key = p_idempotency_key;

  if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'INVALID_ITEMS'; end if;
  if jsonb_array_length(p_items) not between 1 and 50 then raise exception 'INVALID_ITEMS'; end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(v_item->'product_id') is distinct from 'string'
      or (v_item->>'product_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'INVALID_ITEMS';
    end if;
    if (v_item->>'quantity') is null or (v_item->>'quantity') !~ '^[0-9]{1,2}$' then
      raise exception 'INVALID_QUANTITY';
    end if;
    v_qty := (v_item->>'quantity')::int;
    if v_qty < 1 then raise exception 'INVALID_QUANTITY'; end if;
    v_expected := null;
    if v_item ? 'expected_unit_price' then
      if jsonb_typeof(v_item->'expected_unit_price') is distinct from 'number'
        or (v_item->>'expected_unit_price') !~ '^[1-9][0-9]{0,9}$' then
        if v_existing.id is not null then raise exception 'IDEMPOTENCY_MISMATCH'; end if;
        raise exception 'PRICE_CHANGED';
      end if;
      if (v_item->>'expected_unit_price')::bigint > 2147483647 then
        if v_existing.id is not null then raise exception 'IDEMPOTENCY_MISMATCH'; end if;
        raise exception 'PRICE_CHANGED';
      end if;
      v_expected := (v_item->>'expected_unit_price')::int;
    end if;
    v_product_id := (v_item->>'product_id')::uuid;
    if v_items @> jsonb_build_array(jsonb_build_object('product_id', v_product_id)) then
      raise exception 'INVALID_ITEMS';
    end if;
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'product_id', v_product_id, 'quantity', v_qty, 'expected_unit_price', v_expected
    ));
  end loop;
  select jsonb_agg(value order by value->>'product_id') into v_items
    from jsonb_array_elements(v_items);
  v_hash := sha256(convert_to(jsonb_build_array(
    'checkout-v1', p_shop_id, p_method, v_recipient, v_phone, p_township_id, v_address, v_note, v_items
  )::text, 'UTF8'));

  if v_existing.id is not null then
    select request_hash into v_existing_hash from checkout_private.order_requests
      where order_id = v_existing.id;
    if found then
      if v_existing_hash <> v_hash then raise exception 'IDEMPOTENCY_MISMATCH'; end if;
      return v_existing.id;
    end if;

    -- Orders committed before this migration have no original request digest.
    -- Match only what the persisted order can prove. Compare a supplied legacy
    -- quote with the saved unit price, never with today's catalog price.
    if row(v_existing.shop_id, v_existing.delivery_method, v_existing.recipient_name,
           v_existing.phone, v_existing.township_id, v_existing.address, v_existing.note)
       is distinct from row(p_shop_id, p_method, v_recipient, v_phone, p_township_id, v_address, v_note)
      or (select count(*) from public.order_items where order_id = v_existing.id)
         <> jsonb_array_length(v_items)
      or exists (
        select 1 from jsonb_to_recordset(v_items) r(product_id uuid, quantity int, expected_unit_price int)
        where not exists (
          select 1 from public.order_items i where i.order_id = v_existing.id
            and i.product_id = r.product_id and i.quantity = r.quantity
            and (r.expected_unit_price is null or i.unit_price = r.expected_unit_price)
        )
      ) then
      raise exception 'IDEMPOTENCY_MISMATCH';
    end if;
    return v_existing.id;
  end if;

  -- Unquoted legacy requests may recover a matching historical order. A new
  -- purchase always needs a quote on every line, even from an older client.
  if exists (select 1 from jsonb_array_elements(v_items) where value->>'expected_unit_price' is null) then
    raise exception 'PRICE_CHANGED';
  end if;
  select * into v_shop from public.shops where id = p_shop_id;
  if not found or v_shop.status <> 'approved' or not v_shop.is_active then raise exception 'SHOP_UNAVAILABLE'; end if;
  if p_method is null
    or (p_method = 'delivery' and not v_shop.offers_delivery)
    or (p_method = 'pickup' and not v_shop.offers_pickup) then raise exception 'METHOD_UNAVAILABLE'; end if;
  if coalesce(length(v_recipient), 0) = 0 or coalesce(length(v_phone), 0) < 6 then raise exception 'INVALID_CONTACT'; end if;
  if p_method = 'delivery' and v_address is null then raise exception 'INVALID_ADDRESS'; end if;
  if p_method = 'delivery' then v_fee := v_shop.delivery_fee; end if;

  -- Use the same ascending product lock order as POS and stock restoration.
  perform 1 from public.products p
    where p.id in (select (value->>'product_id')::uuid from jsonb_array_elements(v_items))
    order by p.id for update;
  for v_item in select value from jsonb_array_elements(v_items) loop
    select * into v_prod from public.products where id = (v_item->>'product_id')::uuid;
    if not found or v_prod.shop_id <> p_shop_id or not v_prod.is_active then raise exception 'PRODUCT_UNAVAILABLE'; end if;
    v_qty := (v_item->>'quantity')::int;
    v_expected := (v_item->>'expected_unit_price')::int;
    if v_prod.stock < v_qty then raise exception 'OUT_OF_STOCK:%', v_prod.id; end if;
    v_price := case when v_prod.sale_price < v_prod.price then v_prod.sale_price else v_prod.price end;
    if v_price is null or v_price <= 0 then raise exception 'PRODUCT_UNAVAILABLE'; end if;
    if v_price <> v_expected then raise exception 'PRICE_CHANGED'; end if;
    v_subtotal := v_subtotal + v_price::bigint * v_qty;
  end loop;
  if v_subtotal + v_fee > 2147483647 or v_subtotal > 2147483647 then raise exception 'INVALID_ITEMS'; end if;

  insert into public.orders (
    customer_id, shop_id, delivery_method, recipient_name, phone, township_id,
    address, note, subtotal, delivery_fee, total, idempotency_key
  ) values (
    v_uid, p_shop_id, p_method, v_recipient, v_phone, p_township_id,
    v_address, v_note, v_subtotal::int, v_fee, (v_subtotal + v_fee)::int, p_idempotency_key
  ) returning id into v_order;
  insert into checkout_private.order_requests (order_id, request_hash) values (v_order, v_hash);

  perform set_config('bm.stock_reason', 'online_order', true);
  perform set_config('bm.stock_ref', v_order::text, true);
  -- Every quoted price below already matched the locked server price.
  for v_item in select value from jsonb_array_elements(v_items) loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'quantity')::int;
    v_price := (v_item->>'expected_unit_price')::int;
    update public.products set stock = stock - v_qty where id = v_product_id returning * into v_prod;
    insert into public.order_items (order_id, product_id, name, image_url, unit_price, quantity, line_total)
      values (v_order, v_prod.id, v_prod.name, v_prod.images[1], v_price, v_qty, v_price * v_qty);
  end loop;
  perform set_config('bm.stock_reason', '', true);
  perform set_config('bm.stock_ref', '', true);
  insert into public.order_status_history (order_id, status, changed_by) values (v_order, 'pending', v_uid);
  return v_order;
end;
$function$;

revoke all on function public.place_order(uuid, jsonb, public.delivery_method, text, text, uuid, text, text, text) from public, anon;
grant execute on function public.place_order(uuid, jsonb, public.delivery_method, text, text, uuid, text, text, text) to authenticated;
