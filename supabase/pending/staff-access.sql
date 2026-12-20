-- New installation only. No invitation migration required.
begin;
create schema staff_access;
revoke all on schema staff_access from public, anon, authenticated, service_role;
create table staff_access.members (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops on delete cascade,
  owner_id uuid not null,
  account_id uuid not null references auth.users on delete cascade,
  display_name text not null check (length(trim(display_name)) between 1 and 80),
  email text not null,
  active boolean not null default true,
  tools text[] not null default '{}' check (tools <@ array['pos','manage','products','stock','reports','chat']),
  view_orders boolean not null default false,
  unique(shop_id,owner_id,account_id)
);
create index on staff_access.members(account_id) where active;
-- Bound exact-address add attempts per owner, including unsuccessful matches.
create table staff_access.add_attempts (
  owner_id uuid not null, attempted_at timestamptz not null default now()
);
create index on staff_access.add_attempts(owner_id,attempted_at);
revoke all on all tables in schema staff_access from public,anon,authenticated,service_role;
alter table staff_access.members enable row level security;
alter table staff_access.add_attempts enable row level security;

-- Only the authenticated entry point below can invoke these private helpers.
create table staff_access.events(
  event_id uuid primary key default gen_random_uuid(),
  shop_id uuid not null, membership uuid not null, actor_id uuid not null,
  operation text not null, subject text not null, recorded_at timestamptz not null default now(),
  request_id uuid, payload_hash bytea, receipt jsonb,
  unique(membership,request_id)
);
alter table staff_access.events enable row level security;
revoke all on staff_access.events from public,anon,authenticated,service_role;

-- Staff-only variant of 20261118042105 pos_checkout. The dispatcher checks membership first.
create or replace function staff_access.sell(p_shop_id uuid, p_items jsonb, p_payment text, p_cash_received integer, p_expected_total integer, p_idempotency_key text)
returns jsonb language plpgsql set search_path = pg_temp, pg_catalog as $$
declare
  v_uid uuid := auth.uid();
  v_sale public.pos_sales%rowtype;
  v_no bigint;
  v_line record;
  v_e jsonb;
  v_total int := 0;
  v_hash text;
  v_id uuid;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_idempotency_key is null or length(p_idempotency_key) < 8 or length(p_idempotency_key) > 100 then raise exception 'INVALID_KEY'; end if;
  if p_payment is null or p_payment not in ('cash','kbzpay','wave','other') then raise exception 'INVALID_PAYMENT'; end if;
  if p_payment <> 'cash' and p_cash_received is not null then raise exception 'CASH_NOT_ALLOWED'; end if;
  if p_cash_received is not null and p_cash_received < 0 then raise exception 'CASH_TOO_LOW'; end if;

  if p_items is null or jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 100 then
    raise exception 'INVALID_ITEMS'; end if;
  for v_e in select * from jsonb_array_elements(p_items) loop
    if jsonb_typeof(v_e) is distinct from 'object'
      or jsonb_typeof(v_e->'product_id') is distinct from 'string'
      or (v_e->>'product_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'INVALID_ITEMS'; end if;
    if jsonb_typeof(v_e->'quantity') is distinct from 'number' or (v_e->>'quantity') !~ '^[0-9]{1,3}$'
      or (v_e->>'quantity')::int < 1 then raise exception 'INVALID_QUANTITY'; end if;
  end loop;

  create temp table if not exists _bm_staff_req(product_id uuid primary key, qty int not null) on commit drop;
  truncate _bm_staff_req;
  insert into _bm_staff_req
    select (e->>'product_id')::uuid, sum((e->>'quantity')::int) from jsonb_array_elements(p_items) e group by 1;
  if not exists (select 1 from _bm_staff_req) then raise exception 'INVALID_ITEMS'; end if;
  if exists (select 1 from _bm_staff_req where qty < 1 or qty > 999) then raise exception 'INVALID_QUANTITY'; end if;

  select md5(jsonb_build_object(
      'items', (select jsonb_agg(jsonb_build_array(product_id::text, qty) order by product_id) from _bm_staff_req),
      'payment', p_payment, 'cash', p_cash_received)::text) into v_hash;

  perform pg_advisory_xact_lock(hashtextextended('pos:' || p_shop_id::text || ':' || p_idempotency_key, 0));
  select * into v_sale from public.pos_sales where shop_id = p_shop_id and idempotency_key = p_idempotency_key;
  if found then
    if v_sale.created_by <> v_uid or v_sale.request_hash <> v_hash then raise exception 'IDEMPOTENCY_MISMATCH'; end if;
    return jsonb_build_object('sale_id', v_sale.id, 'sale_number', v_sale.sale_number, 'total', v_sale.total, 'change_due', v_sale.change_due, 'replayed', true);
  end if;

  perform 1 from public.products p where p.shop_id=p_shop_id and p.is_active and p.id in (select product_id from _bm_staff_req) order by p.id for update;
  if (select count(*) from public.products p join _bm_staff_req r on r.product_id = p.id where p.shop_id = p_shop_id and p.is_active) <> (select count(*) from _bm_staff_req) then
    raise exception 'PRODUCT_UNAVAILABLE'; end if;
  if exists (select 1 from jsonb_array_elements(p_items) e
      join public.products p on p.id=(e->>'product_id')::uuid
      where (e->>'price')::int is distinct from least(p.price,p.sale_price))
    then raise exception 'PRICE_CHANGED:line'; end if;
  for v_line in select p.id from public.products p join _bm_staff_req r on r.product_id = p.id
      where (case when p.sale_price is not null and p.sale_price < p.price then p.sale_price else p.price end) <= 0 order by p.id limit 1 loop
    raise exception 'ZERO_PRICE:%', v_line.id;
  end loop;
  for v_line in select p.id from public.products p join _bm_staff_req r on r.product_id = p.id where p.stock < r.qty order by p.id limit 1 loop
    raise exception 'OUT_OF_STOCK:%', v_line.id;
  end loop;
  select sum(r.qty * (case when p.sale_price is not null and p.sale_price < p.price then p.sale_price else p.price end))::int into v_total
    from public.products p join _bm_staff_req r on r.product_id = p.id;
  if v_total is null or v_total <= 0 then raise exception 'INVALID_ITEMS'; end if;
  if p_expected_total is distinct from v_total then raise exception 'PRICE_CHANGED:%', v_total; end if;
  if p_cash_received is not null and p_cash_received < v_total then raise exception 'CASH_TOO_LOW'; end if;

  insert into public.pos_counters(shop_id, last_no) values (p_shop_id, 1)
    on conflict (shop_id) do update set last_no = public.pos_counters.last_no + 1 returning last_no into v_no;
  insert into public.pos_sales(shop_id, sale_number, payment_method, subtotal, total, cash_received, change_due, idempotency_key, request_hash, created_by)
    values (p_shop_id, v_no, p_payment, v_total, v_total, p_cash_received, case when p_cash_received is null then null else p_cash_received - v_total end, p_idempotency_key, v_hash, v_uid)
    returning id into v_id;
  insert into public.pos_sale_items(sale_id, product_id, name, sku, barcode, unit_price, quantity, line_total)
    select v_id, p.id, p.name, p.sku, p.barcode, x.price, r.qty, x.price * r.qty
    from public.products p join _bm_staff_req r on r.product_id = p.id
    cross join lateral (select case when p.sale_price is not null and p.sale_price < p.price then p.sale_price else p.price end as price) x;
  perform set_config('bm.stock_reason','pos_sale',true);
  perform set_config('bm.stock_ref', v_id::text, true);
  update public.products p set stock = p.stock - r.qty from _bm_staff_req r where r.product_id = p.id;
  perform set_config('bm.stock_reason','',true);
  perform set_config('bm.stock_ref','',true);
  return jsonb_build_object('sale_id', v_id, 'sale_number', v_no, 'total', v_total,
    'change_due', case when p_cash_received is null then null else p_cash_received - v_total end, 'replayed', false);
end $$;

create function staff_access.operate(m staff_access.members, op text, a jsonb)
returns jsonb language plpgsql set search_path=pg_catalog,pg_temp as $func$
declare
  required text;
  data jsonb;
  key_id uuid;
  prior staff_access.events%rowtype;
  digest bytea;
  target text;
  product public.products%rowtype;
  ord public.orders%rowtype;
  conversation public.conversations%rowtype;
  next_status public.order_status;
  qty integer;
  new_price integer;
  stamp timestamptz;
  event uuid := gen_random_uuid();
  skip_rows int := greatest(0,coalesce((a->>'offset')::int,0));
begin
  required := case
    when op in ('pos','sale') then 'pos'
    when op in ('queue','advance') then 'manage'
    when op in ('products','edit') then 'products'
    when op in ('stock','count') then 'stock'
    when op='reports' then 'reports'
    when op in ('chat','thread','reply') then 'chat' end;
  if required is null or not (required=any(m.tools)) then return null; end if;

  if op in ('pos','products','stock') then
    select jsonb_agg(t) into data from (
      select p.id,p.name,
        case when op='products' then p.description end description,
        case when op='products' then p.updated_at end version,
        case when op<>'stock' then p.price end price,
        case when op<>'stock' then p.sale_price end sale_price,
        case when op<>'products' then p.stock end stock
      from public.products p where p.shop_id=m.shop_id and (op<>'pos' or p.is_active)
        and (coalesce(a->>'q','')='' or position(lower(a->>'q') in lower(p.name))>0
          or p.sku=a->>'q' or p.barcode=a->>'q')
      order by p.name,p.id limit 31 offset skip_rows
    ) t;
  elsif op='queue' then
    -- Only routing metadata, never the order contents, amount or customer.
    select jsonb_agg(t) into data from (
      select order_no,status,delivery_method from public.orders
      where shop_id=m.shop_id and status not in ('completed','cancelled')
      order by order_no limit 31 offset skip_rows
    ) t;
  elsif op='reports' then
    stamp := ((a->>'day')::date)::timestamp at time zone 'Asia/Yangon';
    if stamp is null then return null; end if;
    select jsonb_build_object('pos',(
        select jsonb_build_object('count',count(*),'total',coalesce(sum(total),0))
        from public.pos_sales where shop_id=m.shop_id and status='completed'
        and created_at>=stamp and created_at<stamp+interval '24 hours'),
      'online',(
        select jsonb_build_object('count',count(*),'total',coalesce(sum(subtotal),0))
        from (select o.subtotal,coalesce((select max(h.created_at) from public.order_status_history h
          where h.order_id=o.id and h.status='completed'),o.updated_at) done_at
          from public.orders o where o.shop_id=m.shop_id and o.status='completed') d
        where d.done_at>=stamp and d.done_at<stamp+interval '24 hours')) into data;
    return data;
  elsif op='chat' then
    select jsonb_agg(t) into data from (
      select id,customer_name,last_message from public.conversations
      where shop_id=m.shop_id and customer_id<>m.account_id
      order by last_message_at desc,id limit 31 offset skip_rows
    ) t;
  elsif op='thread' then
    select * into conversation from public.conversations where id=(a->>'id')::uuid
      and shop_id=m.shop_id and customer_id<>m.account_id for share;
    if not found then return null; end if;
    select jsonb_agg(t) into data from (
      select id,body,created_at,sender_id=conversation.customer_id as customer
      from public.messages where conversation_id=conversation.id
      order by created_at desc,id desc limit 31 offset skip_rows
    ) t;
  else
    -- Lock and replay only after checking current membership and this operation's grant.
    key_id := (a->>'key')::uuid;
    if key_id is null then return null; end if;
    digest := sha256(convert_to(a::text,'UTF8'));
    perform pg_advisory_xact_lock(hashtextextended(m.id::text||key_id::text,0));
    select * into prior from staff_access.events where membership=m.id and request_id=key_id;
    if found then
      if prior.operation<>op or prior.payload_hash<>digest then return '{"conflict":true}'; end if;
      return prior.receipt;
    end if;
    if op='sale' then
      data := staff_access.sell(m.shop_id,a->'items',a->>'payment',(a->>'cash')::int,
        (a->>'total')::int,'staff:'||event::text);
      target := data->>'sale_id';
    elsif op='advance' then
      select * into ord from public.orders
        where shop_id=m.shop_id and order_no=(a->>'number')::bigint for update;
      if not found then return null; end if;
      next_status := (a->>'status')::public.order_status;
      if ord.status::text is distinct from (a->>'expected') or next_status is null or not (
        (ord.status='pending' and next_status='confirmed') or
        (ord.status in ('confirmed','preparing') and
          ((ord.delivery_method='pickup' and next_status='ready') or
           (ord.delivery_method='delivery' and next_status='out_for_delivery'))) or
        (ord.status in ('ready','out_for_delivery') and next_status='completed')
      ) then return '{"conflict":true}'; end if;
      update public.orders set status=next_status where id=ord.id;
      insert into public.order_status_history(order_id,status,changed_by)
        values(ord.id,next_status,m.account_id);
      target := ord.id::text;
    elsif op in ('edit','count') then
      select * into product from public.products where shop_id=m.shop_id
        and id=(a->>'id')::uuid for update;
      if not found then return null; end if;
      target := product.id::text;
      if op='edit' then
        new_price := (a->>'price')::int;
        if product.updated_at is distinct from (a->>'version')::timestamptz
          or coalesce(length(trim(a->>'name')),0) not between 1 and 160
          or coalesce(length(a->>'description'),0)>4000 or new_price is null
          or new_price<=0 or new_price<=product.sale_price then return '{"conflict":true}'; end if;
        update public.products set name=trim(a->>'name'),description=nullif(trim(a->>'description'),''),
          price=new_price,updated_at=clock_timestamp() where id=product.id;
      else
        qty := (a->>'quantity')::int;
        if product.stock is distinct from (a->>'expected')::int or qty is null
          or qty not between 0 and 999999 or qty=product.stock then return '{"conflict":true}'; end if;
        insert into public.stock_adjustments(id,shop_id,product_id,product_name,old_count,new_count,
          reason,note,idempotency_key,created_by)
          values(event,m.shop_id,product.id,product.name,product.stock,qty,'count_correction',
            left(trim(a->>'note'),200),'staff:'||event::text,m.account_id);
        perform set_config('bm.stock_reason','stock_adjusted',true);
        perform set_config('bm.stock_ref',event::text,true);
        perform set_config('bm.stock_note','count_correction',true);
        update public.products set stock=qty where id=product.id;
        perform set_config('bm.stock_reason','',true);
        perform set_config('bm.stock_ref','',true);
        perform set_config('bm.stock_note','',true);
      end if;
    elsif op='reply' then
      select * into conversation from public.conversations where shop_id=m.shop_id
        and id=(a->>'id')::uuid and customer_id<>m.account_id for update;
      if not found or coalesce(length(trim(a->>'body')),0) not between 1 and 2000 then return null; end if;
      insert into public.messages(conversation_id,sender_id,body)
        values(conversation.id,m.account_id,trim(a->>'body')) returning id::text into target;
    else return null;
    end if;
    data := coalesce(data,'{"ok":true}'::jsonb);
    insert into staff_access.events(event_id,shop_id,membership,actor_id,operation,subject,request_id,payload_hash,receipt)
      values(event,m.shop_id,m.id,m.account_id,op,target,key_id,digest,data);
    return data;
  end if;
  return jsonb_build_object('rows',coalesce(data,'[]'));
exception
  when raise_exception then
    if sqlerrm like 'OUT_OF_STOCK:%' or sqlerrm like 'PRICE_CHANGED:%' or sqlerrm in
      ('PRODUCT_UNAVAILABLE','INVALID_PAYMENT','INVALID_ITEMS','INVALID_QUANTITY','CASH_TOO_LOW')
    then return '{"conflict":true}'; end if;
    raise;
end $func$;
revoke all on all functions in schema staff_access from public,anon,authenticated,service_role;

-- PostgREST validates the existing access token. No caller-supplied actor or email claim.
create function public.staff_access_v1(action text, args jsonb default '{}')
returns jsonb language plpgsql security definer
set search_path=pg_catalog,pg_temp as $$
declare
  actor uuid := auth.uid();
  address text;
  shop public.shops%rowtype;
  m staff_access.members%rowtype;
  target uuid;
  label text;
  tool text := coalesce(args->>'tool','orders');
  result jsonb;
begin
  if actor is null then return null; end if;
  select lower(u.email) into address from auth.users u
    where u.id=actor and u.email_confirmed_at is not null and u.deleted_at is null
    and (u.banned_until is null or u.banned_until<=now());
  if address is null then return null; end if;
  if action='workspaces' then
    return coalesce((select jsonb_agg(jsonb_build_object('slug',s.slug,'shop',s.name,
        'name',sm.display_name,'tools',sm.tools,'orders',sm.view_orders,'membership',sm.id) order by s.name,s.id)
      from staff_access.members sm join public.shops s on sm.shop_id=s.id and sm.owner_id=s.owner_id
      where sm.active and sm.account_id=actor and s.is_active and s.status='approved'),'[]');
  end if;
  if action in ('list','add','permission','enabled') then
    select * into shop from public.shops s where s.id=(args->>'shop')::uuid and s.owner_id=actor for share;
    if not found then return null; end if;
    if action='add' then
      if shop.is_active is not true or shop.status is distinct from 'approved' then return null; end if;
      address := lower(trim(args->>'email'));
      label := trim(args->>'name');
      if address is null or address !~ '^[a-z0-9][a-z0-9._+-]{0,63}@gmail[.]com$'
        or label is null or length(label) not between 1 and 80 or label ~ '[[:cntrl:]]'
        or jsonb_typeof(args->'value') not in ('boolean') then return null; end if;
      perform pg_advisory_xact_lock(hashtextextended(actor::text, 0));
      delete from staff_access.add_attempts where owner_id=actor and attempted_at<=now()-interval '1 hour';
      if (select count(*) from staff_access.add_attempts where owner_id=actor)>=30 then
        return '{"limited":true}';
      end if;
      insert into staff_access.add_attempts(owner_id) values(actor);
      -- Never return the matching user, or expose a separate lookup.
      select case when count(*)=1 then (array_agg(u.id))[1] end into target
        from auth.users u where lower(u.email)=address and u.email_confirmed_at is not null
        and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now());
      if target is null then return '{"setup":true}'; end if;
      insert into staff_access.members(shop_id,owner_id,account_id,display_name,email,view_orders,tools)
        values(shop.id,actor,target,label,address,coalesce((args->>'value')::boolean,false),array(select distinct jsonb_array_elements_text(coalesce(args->'tools','[]'))))
        on conflict(shop_id,owner_id,account_id) do nothing;
      if not found then return '{"duplicate":true}'; end if;
    elsif action<>'list' then
      if jsonb_typeof(args->'value') is distinct from 'boolean' then return null; end if;
      if tool not in ('orders','pos','manage','products','stock','reports','chat') then return null; end if;
      update staff_access.members set
        tools=case when action<>'permission' or tool='orders' then tools
          when (args->>'value')::boolean then array_append(array_remove(tools,tool),tool)
          else array_remove(tools,tool) end,
        view_orders=case when action='permission' and tool='orders' then (args->>'value')::boolean else view_orders end,
        active=case when action='enabled' then (args->>'value')::boolean else active end
      where id=(args->>'id')::uuid and shop_id=shop.id and owner_id=actor;
      if not found then return null; end if;
    end if;
    return jsonb_build_object('members',coalesce((select jsonb_agg(jsonb_build_object(
      'id',id,'name',display_name,'email',email,'active',active,'orders',view_orders,'tools',tools) order by display_name,id)
      from staff_access.members where shop_id=shop.id and owner_id=actor),'[]'));
  end if;
  select * into shop from public.shops s where s.slug=args->>'slug'
    and s.status='approved' and s.is_active for share;
  if not found then return null; end if;
  if action is null then return null; end if;
  select * into m from staff_access.members where shop_id=shop.id and owner_id=shop.owner_id
    and account_id=actor and active for share;
  if not found then return null; end if;
  if args ? 'membership' and (args->>'membership') is distinct from m.id::text then return null; end if;
  if action<>'orders' then return staff_access.operate(m,action,args); end if;
  if not m.view_orders then return '{"orders":false}'; end if;
  select jsonb_agg(t order by t.order_no desc) into result from (
    select o.order_no,o.created_at,o.status,o.delivery_method,o.total,
      (select jsonb_agg(jsonb_build_object('name',i.name,'quantity',i.quantity,'amount',i.line_total))
         from public.order_items i where i.order_id=o.id) as items
    from public.orders o where o.shop_id=m.shop_id
      and (args->>'before' is null or o.order_no < (args->>'before')::bigint)
    order by o.order_no desc limit 21
  ) t;
  return jsonb_build_object('orders',true,'rows',coalesce(result,'[]'));
end $$;
revoke all on function public.staff_access_v1(text,jsonb) from public,anon,service_role;
grant execute on function public.staff_access_v1(text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
