-- Review only. This file is outside the migrations directory.
-- Deploy only after the database change is approved and verified in staging.

create or replace function public.place_order(p_shop_id uuid, p_items jsonb, p_method delivery_method, p_recipient_name text, p_phone text, p_township_id uuid, p_address text, p_note text, p_idempotency_key text)
 returns uuid language plpgsql security definer set search_path to 'public' as $function$
declare
  v_uid uuid := auth.uid(); v_existing uuid; v_existing_shop uuid;
  v_shop public.shops%rowtype; v_item jsonb; v_prod public.products%rowtype;
  v_qty int; v_price int; v_subtotal int := 0; v_fee int := 0; v_order uuid;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_idempotency_key is null or length(p_idempotency_key) < 8 then raise exception 'INVALID_KEY'; end if;
  -- Wait for the first attempt before reading the saved order during a retry.
  perform pg_advisory_xact_lock(hashtextextended('online:' || v_uid::text || ':' || p_idempotency_key, 0));
  select id, shop_id into v_existing, v_existing_shop from public.orders
    where customer_id = v_uid and idempotency_key = p_idempotency_key;
  if v_existing is not null then
    if v_existing_shop is distinct from p_shop_id then raise exception 'IDEMPOTENCY_MISMATCH'; end if;
    return v_existing;
  end if;
  select * into v_shop from public.shops where id = p_shop_id;
  if not found or v_shop.status <> 'approved' or not v_shop.is_active then raise exception 'SHOP_UNAVAILABLE'; end if;
  if p_method = 'delivery' and not v_shop.offers_delivery then raise exception 'METHOD_UNAVAILABLE'; end if;
  if p_method = 'pickup' and not v_shop.offers_pickup then raise exception 'METHOD_UNAVAILABLE'; end if;
  if coalesce(length(trim(p_recipient_name)),0) = 0 or coalesce(length(trim(p_phone)),0) < 6 then raise exception 'INVALID_CONTACT'; end if;
  if p_method = 'delivery' and coalesce(length(trim(p_address)),0) = 0 then raise exception 'INVALID_ADDRESS'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 50 then raise exception 'INVALID_ITEMS'; end if;
  if p_method = 'delivery' then v_fee := v_shop.delivery_fee; end if;
  insert into public.orders (customer_id, shop_id, delivery_method, recipient_name, phone, township_id, address, note, subtotal, delivery_fee, total, idempotency_key)
  values (v_uid, p_shop_id, p_method, trim(p_recipient_name), trim(p_phone), p_township_id, nullif(trim(coalesce(p_address,'')),''), nullif(trim(coalesce(p_note,'')),''), 0, v_fee, 0, p_idempotency_key)
  returning id into v_order;
  perform 1 from public.products where id in (
    select (e->>'product_id')::uuid from jsonb_array_elements(p_items) e
    where jsonb_typeof(e) = 'object' and (e->>'product_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  ) order by id for update;
  perform set_config('bm.stock_reason','online_order',true);
  perform set_config('bm.stock_ref', v_order::text, true);
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::int;
    if v_qty is null or v_qty < 1 or v_qty > 99 then raise exception 'INVALID_QUANTITY'; end if;
    select * into v_prod from public.products where id = (v_item->>'product_id')::uuid for update;
    if not found or v_prod.shop_id <> p_shop_id or not v_prod.is_active then raise exception 'PRODUCT_UNAVAILABLE'; end if;
    if v_prod.stock < v_qty then raise exception 'OUT_OF_STOCK:%', v_prod.id; end if;
    v_price := case when v_prod.sale_price is not null and v_prod.sale_price < v_prod.price then v_prod.sale_price else v_prod.price end;
    -- An explicit quote is checked under the same lock as the stock change.
    -- Requests from older clients omit it and retain the current RPC contract.
    if v_item ? 'expected_unit_price' and
       v_item->'expected_unit_price' is distinct from to_jsonb(v_price) then
      raise exception 'PRICE_CHANGED';
    end if;
    update public.products set stock = stock - v_qty where id = v_prod.id;
    insert into public.order_items(order_id, product_id, name, image_url, unit_price, quantity, line_total)
    values (v_order, v_prod.id, v_prod.name, v_prod.images[1], v_price, v_qty, v_price * v_qty);
    v_subtotal := v_subtotal + v_price * v_qty;
  end loop;
  perform set_config('bm.stock_reason','',true);
  perform set_config('bm.stock_ref','',true);
  update public.orders set subtotal = v_subtotal, total = v_subtotal + v_fee where id = v_order;
  insert into public.order_status_history(order_id, status, changed_by) values (v_order, 'pending', v_uid);
  return v_order;
end; $function$;
