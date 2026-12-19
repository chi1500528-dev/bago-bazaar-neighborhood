-- Optional pilot. Not required for regular checkout or Staff. Fresh install only.
begin;
alter table public.orders alter column customer_id drop not null;
create schema guest_private;
revoke all on schema guest_private from public, anon, authenticated, service_role;
create table guest_private.receipts (
  order_id uuid primary key references public.orders(id) on delete cascade,
  digest text unique not null,
  fingerprint bytea not null,
  shop_id uuid not null,
  phone_key text not null
);
create index on guest_private.receipts(shop_id,phone_key);
create table guest_private.budget (operation text primary key, minute timestamptz not null, hits int not null);
alter table guest_private.receipts enable row level security;
alter table guest_private.budget enable row level security;
revoke all on all tables in schema guest_private from public,anon,authenticated,service_role;

-- Separate transaction: failed submissions still consume the single-shop budget.
create function public.guest_budget(p_action text) returns boolean
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare n int;
begin
 if p_action not in ('place','find') then return false; end if;
 insert into guest_private.budget as b values(p_action,date_trunc('minute',now()),1)
 on conflict(operation) do update set minute=excluded.minute,
 hits=case when b.minute=excluded.minute then b.hits+1 else 1 end returning hits into n;
 return n<=case when p_action='place' then 30 else 120 end;
end; $$;

create function public.place_guest_order(p_shop_id uuid,p_items jsonb,p_method public.delivery_method,
 p_recipient_name text,p_phone text,p_address text,p_digest text)
returns bigint language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
 v_phone text := regexp_replace(p_phone,'[^0-9]','','g');
 v_existing guest_private.receipts%rowtype;
 v_request bytea:=sha256(convert_to(jsonb_build_array(p_shop_id,p_items,p_method,p_recipient_name,p_phone,p_address)::text,'UTF8'));
 v_shop public.shops%rowtype; v_item jsonb; v_prod public.products%rowtype;
 v_qty int; v_price int; v_subtotal int:=0; v_order uuid; v_no bigint;
begin
 if p_digest is null or p_digest !~ '^[0-9a-f]{64}$' then raise exception 'INVALID_KEY'; end if;
 if v_phone like '00959%' then v_phone:=substr(v_phone,3); end if;
 if v_phone like '959%' then v_phone:='0'||substr(v_phone,3); end if;
 if coalesce(length(v_phone),0) not between 6 and 15 or coalesce(length(trim(p_recipient_name)),0) not between 1 and 100 then raise exception 'INVALID_CONTACT'; end if;
 perform pg_advisory_xact_lock(hashtextextended('guest-key:'||p_digest,0));
 select * into v_existing from guest_private.receipts where digest=p_digest;
 if found then
   if v_existing.fingerprint<>v_request then raise exception 'IDEMPOTENCY_MISMATCH'; end if;
   return (select order_no from public.orders where id=v_existing.order_id);
 end if;
 select * into v_shop from public.shops where id=p_shop_id for share;
 if not found or v_shop.slug is distinct from 'aye-myit-tar-baby-mum-store' or v_shop.status<>'approved' or not v_shop.is_active then raise exception 'GUEST_CHECKOUT_OFF'; end if;
 perform pg_advisory_xact_lock(hashtextextended('guest:'||p_shop_id::text||':'||v_phone,0));
 if (select count(*) from guest_private.receipts r join public.orders o on o.id=r.order_id
     where r.shop_id=p_shop_id and r.phone_key=v_phone and o.status not in ('completed','cancelled'))>=2 then raise exception 'GUEST_LIMIT'; end if;
 if p_method is null or (p_method='delivery' and not v_shop.offers_delivery) or (p_method='pickup' and not v_shop.offers_pickup) then raise exception 'METHOD_UNAVAILABLE'; end if;
 if p_method='delivery' and coalesce(length(trim(p_address)),0)=0 then raise exception 'INVALID_ADDRESS'; end if;
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 50 then raise exception 'INVALID_ITEMS'; end if;
 insert into public.orders(customer_id,shop_id,delivery_method,recipient_name,phone,address,subtotal,delivery_fee,total,idempotency_key)
 values(null,p_shop_id,p_method,trim(p_recipient_name),trim(p_phone),case when p_method='delivery' then trim(p_address) end,0,0,0,gen_random_uuid()::text)
 returning id,order_no into v_order,v_no;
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
    if v_price is distinct from (v_item->>'expected_unit_price')::int then raise exception 'PRICE_CHANGED'; end if;
    update public.products set stock = stock - v_qty where id = v_prod.id;
    insert into public.order_items(order_id, product_id, name, image_url, unit_price, quantity, line_total)
    values (v_order, v_prod.id, v_prod.name, v_prod.images[1], v_price, v_qty, v_price * v_qty);
    v_subtotal := v_subtotal + v_price * v_qty;
  end loop;
  perform set_config('bm.stock_reason','',true);
  perform set_config('bm.stock_ref','',true);
  update public.orders set subtotal = v_subtotal, total = v_subtotal where id = v_order;
  insert into public.order_status_history(order_id, status, changed_by) values (v_order, 'pending', null);
  insert into guest_private.receipts values(v_order,p_digest,v_request,p_shop_id,v_phone);
  return v_no;
end; $$;

create function public.guest_order_status(p_digest text)
returns jsonb language sql stable security definer set search_path=pg_catalog,pg_temp as $$
 select jsonb_build_object('order_no',o.order_no,'status',o.status,'delivery_method',o.delivery_method,'total',o.total,
 'shop',jsonb_build_object('name',s.name,'slug',case when s.is_active and s.status='approved' then s.slug end,'phone',case when s.is_active and s.status='approved' then s.phone end),
 'items',(select jsonb_agg(jsonb_build_object('name',i.name,'quantity',i.quantity,'line_total',i.line_total) order by i.id) from public.order_items i where i.order_id=o.id))
 from guest_private.receipts r join public.orders o on o.id=r.order_id join public.shops s on s.id=o.shop_id
 where r.digest=p_digest;
$$;

revoke all on function public.guest_budget(text), public.place_guest_order(uuid,jsonb,public.delivery_method,text,text,text,text),public.guest_order_status(text) from public,anon,authenticated;
grant execute on function public.guest_budget(text), public.place_guest_order(uuid,jsonb,public.delivery_method,text,text,text,text),public.guest_order_status(text) to service_role;
notify pgrst,'reload schema';
commit;
