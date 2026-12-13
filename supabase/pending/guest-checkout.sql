-- REVIEW DRAFT — NOT APPLIED. Guest checkout pilot (owner decisions, Dec 12 2026).
-- Preview and the live site share one database: apply only after explicit approval,
-- a backup, and a staging run. Nothing in the app calls these objects yet.
--
-- What it changes
--   1. orders.customer_id becomes optional; a guest order carries a hashed private code.
--   2. shops.guest_checkout (default false) — admin-only switch, enforced by shops_guard.
--   3. Two functions callable ONLY by the server (service_role). No table grant or RLS
--      policy is loosened; guests never read or write tables directly.
-- Turning the switch off stops new guest orders; existing guest orders keep working.

alter table public.orders alter column customer_id drop not null;
alter table public.orders add column guest_token_hash text;
alter table public.orders add column if not exists customer_deleted_at timestamptz;
alter table public.orders add constraint orders_customer_or_guest
  check (
    (customer_id is not null and guest_token_hash is null) or
    (customer_id is null and guest_token_hash is not null) or
    (customer_id is null and guest_token_hash is null and customer_deleted_at is not null)
  );
create unique index orders_guest_token_hash_key on public.orders (guest_token_hash)
  where guest_token_hash is not null;
create unique index orders_guest_idempotency_key on public.orders (shop_id, idempotency_key)
  where customer_id is null;
create index orders_guest_phone_idx on public.orders (shop_id, phone) where customer_id is null;

alter table public.shops add column guest_checkout boolean not null default false;

-- Same guard as today plus: only an admin can change guest_checkout.
create or replace function public.shops_guard()
 returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  if public.has_role(auth.uid(),'admin') then return new; end if;
  if tg_op = 'INSERT' then
    new.status := 'pending'; new.is_featured := false; new.is_active := true; new.guest_checkout := false;
    insert into public.user_roles(user_id, role) values (new.owner_id, 'merchant') on conflict do nothing;
  else
    new.status := old.status; new.is_featured := old.is_featured; new.is_active := old.is_active; new.owner_id := old.owner_id;
    new.guest_checkout := old.guest_checkout;
  end if;
  if new.delivery_fee < 0 then new.delivery_fee := 0; end if;
  return new;
end; $function$;

-- Places one guest order. Pricing, stock, fulfilment and item checks mirror place_order;
-- keep the two in sync (and with checkout-price-and-replay.sql when that is rolled out).
create or replace function public.place_guest_order(
  p_shop_id uuid, p_items jsonb, p_method delivery_method, p_recipient_name text, p_phone text,
  p_township_id uuid, p_address text, p_note text, p_idempotency_key text, p_token text)
 returns uuid language plpgsql security definer set search_path to 'public' as $function$
declare
  v_hash text; v_phone text := regexp_replace(coalesce(p_phone,''), '[^0-9]', '', 'g');
  v_existing uuid; v_existing_hash text; v_open int;
  v_shop public.shops%rowtype; v_item jsonb; v_prod public.products%rowtype;
  v_qty int; v_price int; v_subtotal int := 0; v_fee int := 0; v_order uuid;
begin
  if p_idempotency_key is null or length(p_idempotency_key) < 8 then raise exception 'INVALID_KEY'; end if;
  if p_token is null or length(p_token) < 32 or length(p_token) > 512 then raise exception 'INVALID_TOKEN'; end if;
  v_hash := encode(sha256(convert_to(p_token, 'utf8')), 'hex');
  if length(v_phone) < 6 or length(v_phone) > 15 or coalesce(length(trim(p_recipient_name)),0) = 0
    then raise exception 'INVALID_CONTACT'; end if;
  -- One phone at one shop is handled one request at a time, so the limit cannot be raced.
  perform pg_advisory_xact_lock(hashtextextended('guest:' || p_shop_id::text || ':' || v_phone, 0));
  -- A retry of the same request returns the same order and uses no extra slot.
  select id, guest_token_hash into v_existing, v_existing_hash from public.orders
    where shop_id = p_shop_id and customer_id is null and idempotency_key = p_idempotency_key;
  if v_existing is not null then
    if v_existing_hash is distinct from v_hash then raise exception 'IDEMPOTENCY_MISMATCH'; end if;
    return v_existing;
  end if;
  select * into v_shop from public.shops where id = p_shop_id;
  if not found or v_shop.status <> 'approved' or not v_shop.is_active then raise exception 'SHOP_UNAVAILABLE'; end if;
  if not v_shop.guest_checkout then raise exception 'GUEST_CHECKOUT_OFF'; end if;
  -- At most two open guest orders per phone per shop; completed and cancelled do not count.
  select count(*) into v_open from public.orders
    where shop_id = p_shop_id and customer_id is null
      and regexp_replace(phone, '[^0-9]', '', 'g') = v_phone
      and status not in ('completed','cancelled');
  if v_open >= 2 then raise exception 'GUEST_LIMIT'; end if;
  if p_method = 'delivery' and not v_shop.offers_delivery then raise exception 'METHOD_UNAVAILABLE'; end if;
  if p_method = 'pickup' and not v_shop.offers_pickup then raise exception 'METHOD_UNAVAILABLE'; end if;
  if p_method = 'delivery' and coalesce(length(trim(p_address)),0) = 0 then raise exception 'INVALID_ADDRESS'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 50 then raise exception 'INVALID_ITEMS'; end if;
  if p_method = 'delivery' then v_fee := v_shop.delivery_fee; end if;
  insert into public.orders (customer_id, guest_token_hash, shop_id, delivery_method, recipient_name, phone, township_id, address, note, subtotal, delivery_fee, total, idempotency_key)
  values (null, v_hash, p_shop_id, p_method, trim(p_recipient_name), trim(p_phone),
    case when p_method = 'delivery' then p_township_id end,
    case when p_method = 'delivery' then nullif(trim(coalesce(p_address,'')),'') end,
    nullif(trim(coalesce(p_note,'')),''), 0, v_fee, 0, p_idempotency_key)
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
    update public.products set stock = stock - v_qty where id = v_prod.id;
    insert into public.order_items(order_id, product_id, name, image_url, unit_price, quantity, line_total)
    values (v_order, v_prod.id, v_prod.name, v_prod.images[1], v_price, v_qty, v_price * v_qty);
    v_subtotal := v_subtotal + v_price * v_qty;
  end loop;
  perform set_config('bm.stock_reason','',true);
  perform set_config('bm.stock_ref','',true);
  update public.orders set subtotal = v_subtotal, total = v_subtotal + v_fee where id = v_order;
  insert into public.order_status_history(order_id, status, changed_by) values (v_order, 'pending', null);
  return v_order;
end; $function$;

-- Private status page: found only by the full private code, and it never returns the
-- customer's name, phone or address. The shop phone is included only when the shop has one.
create or replace function public.guest_order_status(p_token text)
 returns jsonb language sql stable security definer set search_path to 'public' as $function$
  select jsonb_build_object(
    'order_no', o.order_no, 'status', o.status, 'delivery_method', o.delivery_method,
    'created_at', o.created_at, 'subtotal', o.subtotal, 'delivery_fee', o.delivery_fee, 'total', o.total,
    'shop', jsonb_build_object('name', s.name, 'slug', s.slug, 'phone', nullif(trim(coalesce(s.phone,'')),'')),
    'items', coalesce((select jsonb_agg(jsonb_build_object('name', i.name, 'quantity', i.quantity, 'line_total', i.line_total) order by i.created_at, i.id)
                       from public.order_items i where i.order_id = o.id), '[]'::jsonb))
  from public.orders o join public.shops s on s.id = o.shop_id
  where length(coalesce(p_token,'')) >= 32
    and o.guest_token_hash = encode(sha256(convert_to(p_token, 'utf8')), 'hex');
$function$;

revoke all on function public.place_guest_order(uuid, jsonb, delivery_method, text, text, uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public.guest_order_status(text) from public, anon, authenticated;
grant execute on function public.place_guest_order(uuid, jsonb, delivery_method, text, text, uuid, text, text, text, text) to service_role;
grant execute on function public.guest_order_status(text) to service_role;

-- Review before rollout: every reader that assumes orders.customer_id is set (order
-- detail, merchant order cards, chat links, reports), and the generated types.
-- Enabling the pilot is a separate, later admin action:
--   update public.shops set guest_checkout = true where slug = 'aye-myit-tar-baby-mum-store';
