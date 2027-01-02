-- Draft only. Requires merchandise-only, Staff workspace, reporting and guest checkout.
begin;
create schema bm_choices;
revoke all on schema bm_choices from public,anon,authenticated,service_role;
create table bm_choices.config(
 pid uuid primary key references public.products on delete restrict,
 shop uuid not null references public.shops, revision bigint not null default 1,
 version bigint not null default 1, groups jsonb not null, unique(pid,shop)
);
create table bm_choices.variants(
 id uuid primary key, pid uuid not null, shop uuid not null,
 attrs jsonb not null, price int not null check(price between 1 and 100000000),
 stock int not null check(stock between 0 and 999999), sku text, barcode text, image text,
 cost int check(cost between 0 and 100000000),
 unique(pid,attrs), foreign key(pid,shop) references bm_choices.config(pid,shop)
);
create table bm_choices.addons(
 id uuid primary key, shop uuid not null references public.shops,
 name text not null check(length(trim(name)) between 1 and 60),
 price int not null check(price between 0 and 100000000), stock int check(stock between 0 and 999999),
 enabled boolean not null, cost int check(cost between 0 and 100000000), revision bigint not null default 1
);
create index on bm_choices.addons(shop);
create index on bm_choices.variants(shop);
create table bm_choices.saved(signature text primary key, original text not null, patched text);
alter table public.products add column has_choices boolean not null default false, add column has_variants boolean not null default false;
alter table public.order_items add column selection jsonb;
alter table public.pos_sale_items add column selection jsonb;
revoke all on all tables in schema bm_choices from public,anon,authenticated,service_role;

-- The same transaction lock protects identifier collisions with imports and edits.
create function bm_choices.code_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare s uuid; code text; var boolean:=tg_table_schema='bm_choices';
begin
 if var then s:=new.shop; else s:=new.shop_id; end if;
 for code in select distinct lower(trim(x)) from unnest(array[new.sku,new.barcode]) x
    where nullif(trim(x),'') is not null order by 1 loop
   perform pg_advisory_xact_lock(hashtextextended(s::text||code,119));
   if exists(select from bm_choices.variants v where v.shop=s and (not var or v.id<>new.id)
        and code in (lower(trim(v.sku)),lower(trim(v.barcode)))) or
     (var and exists(select from public.products p where p.shop_id=s
        and code in (lower(trim(p.sku)),lower(trim(p.barcode))))) then raise exception 'DUPLICATE_CODE'; end if;
 end loop;
 return new;
end $$;
create trigger variant_code before insert or update of sku,barcode on bm_choices.variants
 for each row execute function bm_choices.code_guard();
create trigger parent_code before insert or update of sku,barcode,shop_id on public.products
 for each row execute function bm_choices.code_guard();

-- Only a shop owner edits. The snapshot version prevents an open form overwriting a sale.
create function public.product_choices_v1(op text, pid uuid, args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 p public.products; cfg bm_choices.config; v jsonb; a jsonb; g jsonb; k text; keys text[];
 ids uuid[]:='{}'; choices uuid[]:='{}'; variant uuid; sid uuid; owner boolean; editing boolean:=op in ('edit','save');
 code text; first_time boolean; n int; total int; result jsonb;
begin
 if op='scan' then
   sid:=pid;
   if args ? 'membership' then
     select m.shop_id into sid from staff_access.members m join auth.users u on u.id=m.account_id and u.email_confirmed_at is not null
      and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now()) join public.shops s on s.id=m.shop_id and s.owner_id=m.owner_id
      where m.id=(args->>'membership')::uuid and m.account_id=auth.uid() and m.active
       and 'pos'=any(m.tools) and s.slug=args->>'slug' and s.is_active and s.status='approved' for share;
   elsif not coalesce(public.is_shop_owner(sid),false) then raise exception 'FORBIDDEN'; end if;
   if sid is null then raise exception 'FORBIDDEN'; end if;
   code:=lower(trim(args->>'code'));
   select jsonb_build_object('product',v1.pid,'variant',v1.id) into result
    from bm_choices.variants v1 join public.products p1 on p1.id=v1.pid
    where v1.shop=sid and p1.is_active and code in(lower(v1.sku),lower(v1.barcode));
   return result;
 end if;
 if op='save' then
   select * into strict p from public.products where id=pid for update;
 else select * into strict p from public.products where id=pid; end if;
 owner:=coalesce(public.is_shop_owner(p.shop_id),false);
 if op not in ('get','edit','save') or op is null or (editing and not owner)
    or (not owner and not (p.is_active and public.shop_is_public(p.shop_id))) then raise exception 'FORBIDDEN'; end if;
 select * into cfg from bm_choices.config f where f.pid=p.id;
 first_time:=not found;
 if op='save' then
   if (args->>'revision')::bigint is distinct from coalesce(cfg.revision,0) then raise exception 'STALE'; end if;
   if jsonb_typeof(args->'variants') is distinct from 'array' or jsonb_array_length(args->'variants')>100
    or jsonb_typeof(args->'groups') is distinct from 'array' or jsonb_array_length(args->'groups')>12
    or jsonb_typeof(args->'addons') is distinct from 'array' or jsonb_array_length(args->'addons')>300
    or (args->'variants'='[]' and args->'groups'='[]') then raise exception 'INVALID_ITEMS'; end if;
   if first_time then
    insert into bm_choices.config(pid,shop,groups) values(p.id,p.shop_id,args->'groups');
   else
    update bm_choices.config f set groups=args->'groups',version=version+1,revision=revision+1 where f.pid=p.id;
   end if;
   for v in select value from jsonb_array_elements(args->'variants') loop
    variant:=(v->>'id')::uuid;
    if variant is null or variant=any(ids) or jsonb_typeof(v->'attrs') is distinct from 'object'
      or v->'attrs'='{}' or length(v->>'sku')>64 or length(v->>'barcode')>64
      or (nullif(v->>'image','') is not null and not coalesce((v->>'image')=any(p.images),false))
      then raise exception 'INVALID_ITEMS'; end if;
    ids:=array_append(ids,variant);
    if keys is null then keys:=array(select jsonb_object_keys(v->'attrs') order by 1); end if;
    if cardinality(keys)>4 or keys<>array(select jsonb_object_keys(v->'attrs') order by 1)
       or exists(select from jsonb_each(v->'attrs') x where length(trim(x.key)) not between 1 and 30
         or jsonb_typeof(x.value)<>'string' or length(trim(x.value#>>'{}')) not between 1 and 48) then raise exception 'INVALID_ITEMS'; end if;
    insert into bm_choices.variants as b values(variant,p.id,p.shop_id,v->'attrs',(v->>'price')::int,
     (v->>'stock')::int,nullif(trim(v->>'sku'),''),nullif(trim(v->>'barcode'),''),nullif(v->>'image',''),(v->>'cost')::int)
     on conflict(id) do update set price=excluded.price,stock=excluded.stock,sku=excluded.sku,barcode=excluded.barcode,
      image=excluded.image,cost=excluded.cost where b.pid=p.id and b.attrs=excluded.attrs;
    if not found then raise exception 'INVALID_ITEMS'; end if;
   end loop;
   -- Preserve identities for later returns. A retired combination can be set to zero.
   if exists(select from bm_choices.variants x where x.pid=p.id and not x.id=any(ids)) then raise exception 'INVALID_ITEMS'; end if;
   if cardinality(ids)>0 and exists(select from public.order_items i join public.orders o on o.id=i.order_id
     where i.product_id=p.id and i.selection->>'variant' is null and o.status not in ('completed','cancelled')) then raise exception 'OPEN_ORDER'; end if;
   if cardinality(ids)>0 and exists(select from public.pos_sale_items i join public.pos_sales t on t.id=i.sale_id
     where i.product_id=p.id and i.selection->>'variant' is null and t.status='completed') then raise exception 'OPEN_ORDER'; end if;
   for a in select value from jsonb_array_elements(args->'addons') order by value->>'id' loop
    insert into bm_choices.addons as b(id,shop,name,price,stock,enabled,cost)
      values((a->>'id')::uuid,p.shop_id,trim(a->>'name'),(a->>'price')::int,(a->>'stock')::int,(a->>'enabled')::boolean,(a->>'cost')::int)
      on conflict(id) do update set name=excluded.name,price=excluded.price,stock=excluded.stock,enabled=excluded.enabled,
      cost=excluded.cost,revision=b.revision+1 where b.shop=p.shop_id and b.revision=(a->>'revision')::bigint
      and (b.stock is null)=(excluded.stock is null);
    if not found then raise exception 'STALE'; end if;
   end loop;
   for g in select value from jsonb_array_elements(args->'groups') loop
    if coalesce(length(trim(g->>'name')),0) not between 1 and 60 or jsonb_typeof(g->'ids') is distinct from 'array'
     or jsonb_array_length(g->'ids') not between 1 and 30 or not coalesce((g->>'min')::int between 0 and (g->>'max')::int and
       (g->>'max')::int between 1 and 30,false) then raise exception 'INVALID_ITEMS'; end if;
    for k in select jsonb_array_elements_text(g->'ids') loop
      if k::uuid=any(choices) or not exists(select from bm_choices.addons x where x.shop=p.shop_id and x.id=k::uuid)
        then raise exception 'INVALID_ITEMS'; end if;
      choices:=array_append(choices,k::uuid);
    end loop;
   end loop;
   select sum(stock) into total from bm_choices.variants x where x.pid=p.id;
   perform set_config('bm.stock_reason','stock_adjusted',true);
   update public.products set stock=coalesce(total,p.stock),has_choices=true where id=p.id;
   perform set_config('bm.stock_reason','',true);
   return 'true';
 end if;
 return jsonb_build_object('version',coalesce(cfg.version,0),'revision',coalesce(cfg.revision,0),'groups',coalesce(cfg.groups,'[]'),
  'variants',coalesce((select jsonb_agg(case when editing then to_jsonb(x) else to_jsonb(x)-'cost'-'sku'-'barcode' end order by x.id)
    from bm_choices.variants x where x.pid=p.id),'[]'),
  'addons',coalesce((select jsonb_agg(case when editing then to_jsonb(b) else to_jsonb(b)-'cost'-'revision' end order by b.name)
    from bm_choices.addons b where b.shop=p.shop_id and (editing or exists(
     select from jsonb_array_elements(cfg.groups) y where y->'ids' ? b.id::text))),'[]'));
end $$;
revoke all on function public.product_choices_v1 from public,anon,authenticated,service_role;
grant execute on function public.product_choices_v1 to anon,authenticated;

-- Called only after the existing checkout/Staff guards, replay checks and ordered product locks.
create function bm_choices.take_line(s uuid, item jsonb, qty int, channel text)
returns jsonb language plpgsql set search_path='' as $$
declare p public.products; f bm_choices.config; v bm_choices.variants; a bm_choices.addons;
 pick jsonb:=coalesce(item->'selection','{}'); extras jsonb:=coalesce(pick->'addons','{}');
 g jsonb; k text; amount int; sold int; price int; cost int; label text; parts jsonb:='[]'; seen int:=0;
begin
 select * into p from public.products where id=(item->>'product_id')::uuid and shop_id=s for update;
 if not found or (channel<>'pos' and not p.is_active) or qty is null or qty<1 then raise exception 'PRODUCT_UNAVAILABLE'; end if;
 if p.stock<qty then raise exception 'OUT_OF_STOCK:%',p.id; end if;
 select * into f from bm_choices.config where pid=p.id;
 if (p.has_choices and (pick->>'version')::bigint is distinct from f.version)
    or (not p.has_choices and item?'selection') or jsonb_typeof(extras)<>'object'
    then raise exception 'PRODUCT_UNAVAILABLE'; end if;
 price:=least(p.price,p.sale_price);
 select cost_price into cost from public.product_costs where product_id=p.id;
 label:=p.name;
 if exists(select from bm_choices.variants where pid=p.id) then
   update bm_choices.variants set stock=stock-qty where id=(pick->>'variant')::uuid
     and pid=p.id and stock>=qty returning * into v;
   if not found then raise exception 'OUT_OF_STOCK:%',p.id; end if;
   price:=v.price; cost:=v.cost;
   label:=label||' · '||(select string_agg(key||': '||value,', ' order by key) from jsonb_each_text(v.attrs));
 elsif pick->>'variant' is not null then raise exception 'INVALID_ITEMS'; end if;
 for g in select value from jsonb_array_elements(f.groups) loop
  sold:=0;
  for k in select jsonb_array_elements_text(g->'ids') loop
   if not extras?k then continue; end if;
   amount:=(extras->>k)::int;
   if amount is null or amount not between 1 and 30 or extras->k<>to_jsonb(amount) then raise exception 'INVALID_QUANTITY'; end if;
   seen:=seen+1; sold:=sold+amount;
   select * into a from bm_choices.addons where id=k::uuid and shop=s and enabled for update;
   if not found then raise exception 'PRODUCT_UNAVAILABLE'; end if;
   if a.stock is not null then
     if a.stock<amount*qty then raise exception 'OUT_OF_STOCK:%',p.id; end if;
     update bm_choices.addons set stock=stock-amount*qty, revision=revision+1 where id=a.id;
   end if;
   price:=price+a.price*amount; cost:=cost+a.cost*amount;
   label:=label||' · '||a.name||' ×'||amount;
   parts:=parts||jsonb_build_array(jsonb_build_object('id',a.id,'group',g->>'name','name',a.name,
    'qty',amount,'price',a.price,'tracked',a.stock is not null));
  end loop;
  if sold not between (g->>'min')::int and (g->>'max')::int then raise exception 'INVALID_ITEMS'; end if;
 end loop;
 if seen<>(select count(*) from jsonb_object_keys(extras)) then raise exception 'INVALID_ITEMS'; end if;
 if price<=0 then raise exception 'ZERO_PRICE:%',p.id; end if;
 if item?'price' and price is distinct from (item->>'price')::int then raise exception 'PRICE_CHANGED'; end if;
 if (p.has_choices or channel='guest' or item?'expected_unit_price' or item?'price')
   and price is distinct from coalesce((item->>'expected_unit_price')::int,(item->>'price')::int)
   then raise exception 'PRICE_CHANGED'; end if;
 if p.has_choices then update bm_choices.config set revision=revision+1 where pid=p.id; end if;
 update public.products set stock=stock-qty where id=p.id;
 return jsonb_build_object('price',price,'cost',cost,'label',label,'image',coalesce(v.image,p.images[1]),
   'sku',coalesce(v.sku,p.sku),'barcode',coalesce(v.barcode,p.barcode),
   'snapshot',case when p.has_choices then jsonb_build_object('product',p.id,'variant',v.id,'attrs',v.attrs,
    'base',coalesce(v.price,least(p.price,p.sale_price)),'addons',parts,'quantity',qty) end);
end $$;

-- Keep costs in owner-only sale_line_costs. No cost ever enters a public snapshot.
create function bm_choices.write_line(channel text, parent uuid, item jsonb, line jsonb)
returns void language plpgsql set search_path='' as $$
declare qty int:=(item->>'quantity')::int; price int:=(line->>'price')::int; lid uuid;
 pid uuid:=(item->>'product_id')::uuid; snap jsonb:=nullif(line->'snapshot','null');
begin
 if channel='pos' then
   insert into public.pos_sale_items(sale_id,product_id,name,sku,barcode,unit_price,quantity,line_total,selection)
    values(parent,pid,line->>'label',line->>'sku',line->>'barcode',price,qty,price*qty,snap) returning id into lid;
 else
   insert into public.order_items(order_id,product_id,name,image_url,unit_price,quantity,line_total,selection)
    values(parent,pid,line->>'label',line->>'image',price,qty,price*qty,snap) returning id into lid;
 end if;
 if snap is not null then
   update public.sale_line_costs set unit_cost=(line->>'cost')::int where line_id=lid
    and line_type=case when channel='pos' then 'pos' else 'order' end;
   if not found then raise exception 'Missing cost snapshot'; end if;
 end if;
end $$;

create function bm_choices.sell(s uuid, items jsonb, payment text, cash int, expected int, ikey text, fingerprint text)
returns jsonb language plpgsql set search_path='' as $$
declare ticket uuid:=gen_random_uuid(); num bigint; total int:=0; x jsonb; line jsonb; lines jsonb:='[]'; idx int:=0;
begin
 perform set_config('bm.stock_reason','pos_sale',true);
 perform set_config('bm.stock_ref',ticket::text,true);
 for x in select value from jsonb_array_elements(items) loop
   line:=bm_choices.take_line(s,x,(x->>'quantity')::int,'pos');
   lines:=lines||jsonb_build_array(line);
   total:=total+(line->>'price')::int*(x->>'quantity')::int;
 end loop;
 perform set_config('bm.stock_reason','',true);
 perform set_config('bm.stock_ref','',true);
 if total is distinct from expected then raise exception 'PRICE_CHANGED'; end if;
 if cash<total then raise exception 'CASH_TOO_LOW'; end if;
 insert into public.pos_counters(shop_id,last_no) values(s,1) on conflict(shop_id)
  do update set last_no=public.pos_counters.last_no+1 returning last_no into num;
 insert into public.pos_sales(id,shop_id,sale_number,payment_method,subtotal,total,cash_received,change_due,idempotency_key,request_hash,created_by)
 values(ticket,s,num,payment,total,total,cash,cash-total,ikey,fingerprint,auth.uid());
 for x in select value from jsonb_array_elements(items) loop
  perform bm_choices.write_line('pos',ticket,x,lines->idx);
  idx:=idx+1;
 end loop;
 return jsonb_build_object('sale_id',ticket,'sale_number',num,'total',total,'change_due',cash-total,'replayed',false);
end $$;

-- Normal parent restoration is already locked and status guarded. Restore its component rows here.
create function bm_choices.guard_stock() returns trigger language plpgsql security definer set search_path='' as $$
declare why text:=current_setting('bm.stock_reason',true); ref uuid; x jsonb; part jsonb; total int;
begin
 if tg_op='INSERT' then new.has_choices:=false; new.has_variants:=false; return new; end if;
 new.has_choices:=exists(select from bm_choices.config where pid=old.id);
 new.has_variants:=exists(select from bm_choices.variants where pid=old.id);
 if not new.has_choices then return new; end if;
 if new.shop_id<>old.shop_id then raise exception 'FORBIDDEN'; end if;
 if new.stock>old.stock and why in ('pos_void','order_cancelled') then
   ref:=current_setting('bm.stock_ref')::uuid;
   for x in select selection from public.order_items where why='order_cancelled' and order_id=ref and product_id=old.id
     union all select selection from public.pos_sale_items where why='pos_void' and sale_id=ref and product_id=old.id loop
     if x->>'variant' is not null then
       update bm_choices.variants set stock=stock+(x->>'quantity')::int where pid=old.id and id=(x->>'variant')::uuid;
       if not found then raise exception 'Missing variant'; end if;
     end if;
     for part in select value from jsonb_array_elements(x->'addons') loop
      if (part->>'tracked')::boolean then
       update bm_choices.addons set stock=stock+(part->>'qty')::int*(x->>'quantity')::int, revision=revision+1
        where id=(part->>'id')::uuid and shop=old.shop_id and stock is not null;
       if not found then raise exception 'Missing add-on'; end if;
      end if;
     end loop;
   end loop;
   update bm_choices.config set revision=revision+1 where pid=old.id;
 end if;
 select sum(stock) into total from bm_choices.variants where pid=old.id;
 if total is not null and total<>new.stock then raise exception 'VARIANT_STOCK'; end if;
 return new;
end $$;
create trigger choices_guard before insert or update on public.products for each row execute function bm_choices.guard_stock();

-- Keep existing signatures, grants, ordered product locks, keys, Staff authorization and reporting wrappers.
do $patch$
declare sig text; orig text; body text; start_at int; end_at int; marker text; req text;
begin
 foreach sig in array array[
 'public.place_order(uuid,jsonb,public.delivery_method,text,text,uuid,text,text,text)',
 'public.place_guest_order(uuid,jsonb,public.delivery_method,text,text,text,text)',
 'public.pos_checkout(uuid,jsonb,text,integer,integer,text)',
 'staff_access.sell(uuid,jsonb,text,integer,integer,text)',
 'public.staff_workspace_v1(uuid,text,text,jsonb)'] loop
  orig:=pg_get_functiondef(sig::regprocedure);
  if sig like 'public.place%' then
    start_at:=strpos(orig,'if v_prod.stock < v_qty then');
    end_at:=strpos(orig,'v_subtotal := v_subtotal + v_price * v_qty;');
    if start_at=0 or end_at<=start_at or strpos(orig,'v_qty int;')=0 then raise exception 'Unexpected order function %',sig; end if;
    body:=replace(substr(orig,1,start_at-1),'v_qty int;','opt_line jsonb; v_qty int;')||
      $insert$if v_prod.has_choices or v_item?'selection' then
       opt_line:=bm_choices.take_line(p_shop_id,v_item,v_qty,'order');
       v_price:=(opt_line->>'price')::int;
       perform bm_choices.write_line('order',v_order,v_item,opt_line);
      else
      $insert$||substr(orig,start_at,end_at-start_at)||' end if; '||substr(orig,end_at);
    -- The hosted signed-in checkout predates the optional replay hardening draft.
    if sig like 'public.place_order(%' and strpos(orig,'v_existing_shop uuid;')=0 then
      if strpos(orig,'select id into v_existing from public.orders')=0 or
         strpos(orig,'if v_existing is not null then return v_existing; end if;')=0 or
         strpos(orig,'update public.products set stock = stock - v_qty where id = v_prod.id;')=0 then
        raise exception 'Checkout replay drift';
      end if;
      body:=replace(body,'select id into v_existing from public.orders',
       $lock$perform pg_advisory_xact_lock(hashtextextended('online:'||v_uid::text||':'||p_idempotency_key,0));
       select id into v_existing from public.orders$lock$);
      body:=replace(body,'if v_existing is not null then return v_existing; end if;',
       $retry$if v_existing is not null then
         if not exists(select from public.orders where id=v_existing and shop_id=p_shop_id) then raise exception 'IDEMPOTENCY_MISMATCH';end if;
         return v_existing;
       end if;$retry$);
      body:=replace(body,'update public.products set stock = stock - v_qty where id = v_prod.id;',
       $price$if v_item ? 'expected_unit_price' and (v_item->>'expected_unit_price')::int is distinct from v_price then raise exception 'PRICE_CHANGED'; end if;
       update public.products set stock = stock - v_qty where id = v_prod.id;$price$);
    end if;
  elsif sig like 'public.staff_workspace%' then
    body:=replace(orig,'p.id,p.name,p.sku,p.barcode,p.images,p.is_active,p.created_at,',
      'p.id,p.name,p.sku,p.barcode,p.images,p.is_active,p.created_at,p.has_choices,p.has_variants,');
  else
    req:=case when sig like 'staff_access%' then '_bm_staff_req' else '_pos_req' end;
    marker:='raise exception ''PRODUCT_UNAVAILABLE''; end if;';
    if strpos(orig,marker)=0 or strpos(orig,'into v_hash;')=0 or strpos(orig,req)=0 then raise exception 'Unexpected sale function %',sig; end if;
    body:=replace(orig,'into v_hash;', $insert$into v_hash;
      if exists(select from jsonb_array_elements(p_items) x where x?'selection') then
       v_hash:=md5(v_hash||p_items::text);
      end if;$insert$);
    body:=replace(body,marker,marker||'
      if exists(select from public.products p join '||req||$insert$ r on r.product_id=p.id where p.has_choices)
       or exists(select from jsonb_array_elements(p_items) x where x?'selection') then
       $insert$||case when req='_bm_staff_req' then $insert$
        if exists(select from jsonb_array_elements(p_items) x where x->>'price' is null) then raise exception 'PRICE_CHANGED'; end if;
       $insert$ else '' end||$insert$
       return bm_choices.sell(p_shop_id,p_items,p_payment,p_cash_received,p_expected_total,p_idempotency_key,v_hash);
      end if;$insert$);
  end if;
  if body=orig then raise exception 'Definition drift %',sig; end if;
  execute body;
  insert into bm_choices.saved values(sig,orig,pg_get_functiondef(sig::regprocedure));
 end loop;
end $patch$;
revoke all on all functions in schema bm_choices from public,anon,authenticated,service_role;
notify pgrst,'reload schema';
commit;
