-- Pending after staff-reports.sql. No grants on base tables.
begin;
alter table staff_access.members drop constraint members_tools_check,
  add constraint members_tools_check check (tools <@ array['pos','manage','products','stock','reports','chat','adjust']);

-- Extend only the existing owner permission allowlist. Fail closed if the dispatcher changed.
do $patch$
declare
  src text:=pg_get_functiondef('public.staff_access_v1(text,jsonb)'::regprocedure);
  old text:=$s$if tool not in ('orders','pos','manage','products','stock','reports','chat') then$s$;
  replacement text:=$s$if tool not in ('orders','pos','manage','products','stock','reports','chat','adjust') then$s$;
begin
  if position(old in src)=0 then raise exception 'Unexpected staff dispatcher'; end if;
  execute replace(src,old,replacement);
end $patch$;

-- Private per-employee flags. Never move an owner's unread marker on a staff read.
create table if not exists staff_access.inbox_state (
  membership uuid references staff_access.members(id),
  conversation_id uuid references public.conversations(id) on delete cascade,
  read_at timestamptz not null default 'epoch', pinned_at timestamptz, archived_at timestamptz,
  primary key(membership,conversation_id)
);
alter table staff_access.inbox_state enable row level security;
revoke all on staff_access.inbox_state from public,anon,authenticated,service_role;

create function public.staff_workspace_v1(p_member uuid,p_slug text,op text,a jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 m staff_access.members;
 can_stock boolean; can_edit boolean;
 result jsonb; opt jsonb; prior staff_access.events; digest bytea; request uuid; event uuid:=gen_random_uuid();
 base integer; gross integer; disc integer; tax_amount integer; paid integer; tender integer;
 lo timestamptz; hi timestamptz; cid uuid; marker timestamptz; newer boolean;
begin
 select sm.* into m from staff_access.members sm
 join public.shops s on s.id=sm.shop_id and s.owner_id=sm.owner_id
 join auth.users u on u.id=sm.account_id
 where sm.id=p_member and sm.account_id=auth.uid() and sm.active
 and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
 and s.slug=p_slug and s.is_active and s.status='approved' for share of sm,s;
 if not found or op is null or jsonb_typeof(a) is distinct from 'object' then return null; end if;
 can_stock:='stock'=any(m.tools);
 can_edit:='products'=any(m.tools);

 if op in ('catalog','inventory') then
   if op='catalog' and not ('pos'=any(m.tools)) or op='inventory' and not (can_stock or can_edit) then return null; end if;
   if op='inventory' and not can_stock and a->>'filter' in ('low','out') then return null; end if;
   with matches as (
     select p.id,p.name,p.sku,p.barcode,p.images,p.is_active,p.created_at,
       case when op='catalog' or can_stock then p.stock end stock,
       case when op='catalog' or can_edit then p.price end price,
       case when op='catalog' or can_edit then p.sale_price end sale_price,
       case when op='inventory' and can_edit then p.description end description,
       p.updated_at
     from public.products p where p.shop_id=m.shop_id and (op='inventory' or p.is_active)
       and (not (a?'ids') or a->'ids' ? p.id::text)
       and (not (a?'barcode') or p.barcode=a->>'barcode')
       and (not (a?'sku') or lower(p.sku)=lower(a->>'sku'))
       and (coalesce(a->>'q','')='' or position(lower(a->>'q') in lower(p.name))>0
         or position(lower(a->>'q') in lower(p.sku))>0 or position(lower(a->>'q') in lower(p.barcode))>0)
       and case when op='catalog' then true when a->>'filter'='low' then p.stock between 1 and 5
         when a->>'filter'='out' then p.stock<=0 when a->>'filter'='active' then p.is_active
         when a->>'filter'='hidden' then not p.is_active else true end
   ), page as (select * from matches order by case when op='catalog' then name end,
      case when op='inventory' and a->>'filter'='low' then stock end,
      case when op='inventory' and a->>'filter'<>'low' then created_at end desc,id
      limit greatest(1,least(1000,coalesce((a->>'limit')::int,1000))) offset greatest(0,(a->>'offset')::int))
   select jsonb_build_object('rows',coalesce((select jsonb_agg(page) from page),'[]'),'count',(select count(*) from matches)) into result;
   return result;
 elsif op='day' and 'pos'=any(m.tools) then
   lo:=(a->>'day')::date::timestamp at time zone 'Asia/Yangon';
   with sales as (select id,sale_number,status,payment_method,total,created_at from public.pos_sales
    where shop_id=m.shop_id and created_by=m.account_id and created_at>=lo and created_at<lo+interval '24 hours')
   select jsonb_build_object('day',a->>'day','sales',coalesce(jsonb_agg(sales order by created_at desc,sale_number desc),'[]'),
     'revenue',coalesce(sum(total) filter(where status='completed'),0),'count',count(*) filter(where status='completed'),
     'voided',count(*) filter(where status='voided'),'by_method',coalesce((select jsonb_object_agg(payment_method,n)
       from (select payment_method,sum(total) n from sales where status='completed' group by payment_method) b),'{}'))
    into result from sales;
   return result;
 elsif op='checkout' and 'pos'=any(m.tools) then
   request:=(a->>'key')::uuid;
   if request is null then return null; end if;
   digest:=sha256(convert_to(a::text,'UTF8'));
   perform pg_advisory_xact_lock(hashtextextended(m.id::text||request::text,0));
   select * into prior from staff_access.events where membership=m.id and request_id=request;
   if found then
     if prior.operation<>op or prior.payload_hash is distinct from digest then raise exception 'IDEMPOTENCY_MISMATCH'; end if;
     return prior.receipt||'{"replayed":true}'::jsonb;
   end if;
   paid:=(a->>'expectedTotal')::int;
   tender:=(a->>'cash')::int;
   base:=paid;
   if a?'extras' then
     if not ('adjust'=any(m.tools)) then raise exception 'FORBIDDEN'; end if;
     opt:=a->'extras';
     base:=(opt->>'base')::int;
     if jsonb_typeof(opt) is distinct from 'object' or base is null or base<=0
       or coalesce(length(opt->>'modifier'),61)>60 or coalesce((opt->>'amount')::int,-1)<0
       or ((opt->>'amount')::int>0 and nullif(trim(opt->>'modifier'),'') is null)
       or coalesce((opt->>'discount')::numeric,0) not between 0 and 99.99
       or coalesce((opt->>'rate')::numeric,0) not between 0 and 100
       or coalesce(scale((opt->>'rate')::numeric),0)>2 or coalesce(scale((opt->>'discount')::numeric),0)>2
       then raise exception 'INVALID_ITEMS'; end if;
     opt:=jsonb_build_object('base',base,'amount',(opt->>'amount')::int,'modifier',opt->>'modifier',
       'discount',(opt->>'discount')::numeric,'rate',(opt->>'rate')::numeric);
     gross:=base+(opt->>'amount')::int;
     disc:=round(gross::numeric*coalesce((opt->>'discount')::numeric,0)/100);
     tax_amount:=round((gross-disc)::numeric*coalesce((opt->>'rate')::numeric,0)/100);
     if paid is distinct from gross-disc+tax_amount or paid<=0 then raise exception 'INVALID_ITEMS'; end if;
   end if;
   if tender is not null and a->>'payment'<>'cash' then raise exception 'CASH_NOT_ALLOWED'; end if;
   if tender<paid then raise exception 'CASH_TOO_LOW'; end if;
   result:=staff_access.sell(m.shop_id,a->'items',a->>'payment',case when opt is null then tender end,base,'staff:'||event::text);
   if opt is not null then
     update bm_reports.tickets set options=opt||jsonb_build_object('cash',tender),
      discount=case when opt->>'discount' is not null then disc end,
      tax=case when opt->>'rate' is not null then tax_amount end where sale=(result->>'sale_id')::uuid;
     if not found then raise exception 'NO_SNAPSHOT'; end if;
     update public.pos_sales set total=paid,cash_received=tender,change_due=tender-paid,
       ticket_details=opt||jsonb_build_object('discountValue',disc,'taxValue',tax_amount)
       where id=(result->>'sale_id')::uuid and shop_id=m.shop_id;
     result:=result||jsonb_build_object('total',paid,'change_due',tender-paid);
   end if;
   insert into staff_access.events(event_id,shop_id,membership,actor_id,operation,subject,request_id,payload_hash,receipt)
     values(event,m.shop_id,m.id,m.account_id,op,result->>'sale_id',request,digest,result);
   return result;
 elsif op in ('orders','detail') and (m.view_orders or 'manage'=any(m.tools)) then
   if op='detail' then
     select jsonb_build_object('id',o.id,'order_no',o.order_no,'status',o.status,'delivery_method',o.delivery_method,
      'created_at',case when m.view_orders then o.created_at end,
      'shops',jsonb_build_object('name',s.name),
      'subtotal',case when m.view_orders then o.subtotal end,'total',case when m.view_orders then o.total end,
      'delivery_fee',case when m.view_orders then o.delivery_fee end,
      'order_items',case when m.view_orders then (select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'name',i.name,
       'quantity',i.quantity,'line_total',i.line_total,'image_url',i.image_url)),'[]') from public.order_items i where i.order_id=o.id) end,
      'order_status_history',case when m.view_orders then (select coalesce(jsonb_agg(jsonb_build_object(
       'id',h.id,'created_at',h.created_at,'status',h.status)),'[]') from public.order_status_history h where h.order_id=o.id) end)
     into result from public.orders o join public.shops s on s.id=o.shop_id
     where o.id=(a->>'id')::uuid and o.shop_id=m.shop_id and (m.view_orders or o.status not in ('cancelled','completed'));
     return result;
   end if;
   with available as (
     select id,order_no,status,delivery_method,case when m.view_orders then created_at end created_at,
       case when m.view_orders then total end total from public.orders
     where shop_id=m.shop_id and (m.view_orders or status not in ('cancelled','completed'))
     and (not (a?'from') or (m.view_orders and created_at>=(a->>'from')::timestamptz and created_at<(a->>'to')::timestamptz))
   ), matches as (select * from available where a->'statuses' ? status::text),
   page as (select * from matches order by created_at desc,order_no desc limit least(100,(a->>'limit')::int) offset greatest(0,(a->>'offset')::int))
   select jsonb_build_object('counts',(select jsonb_object_agg(status,n) from (select status,count(*) n from available group by status) c),
     'count',(select count(*) from matches),'rows',coalesce((select jsonb_agg(jsonb_strip_nulls(to_jsonb(page))) from page),'[]')) into result;
   return result;
 elsif 'chat'=any(m.tools) then
   cid:=(a->>'id')::uuid;
   newer:=coalesce(a->>'direction'='newer',false);
   marker:=(a#>>'{cursor,at}')::timestamptz;
   -- Match the Staff inbox Unread view across all pages, without returning message data.
   if op='unread' then
     return (select to_jsonb(count(*)) from public.conversations c
       left join staff_access.inbox_state r on r.membership=m.id and r.conversation_id=c.id
       where c.shop_id=m.shop_id and c.customer_id<>m.account_id
       and nullif(c.last_message,'') is not null and r.archived_at is null
       and c.last_message_at>coalesce(r.read_at,'epoch'::timestamptz));
   elsif op='states' then
     return coalesce((select jsonb_agg(jsonb_build_object('conversation_id',r.conversation_id,
       'archived_at',r.archived_at,'pinned_at',r.pinned_at)) from staff_access.inbox_state r
       join public.conversations c on c.id=r.conversation_id where r.membership=m.id and c.shop_id=m.shop_id
       and c.customer_id<>m.account_id and (r.archived_at is not null or r.pinned_at is not null)),'[]');
   elsif op='inbox' then
     select coalesce(jsonb_agg(t),'[]') into result from (
       select c.id,m.id shop_id,c.customer_name,c.last_message,c.last_message_at,coalesce(r.read_at,'epoch') shop_last_read
       from public.conversations c left join staff_access.inbox_state r on r.membership=m.id and r.conversation_id=c.id
       where c.shop_id=m.shop_id and c.customer_id<>m.account_id and c.last_message is not null
       and (not (a?'ids') or a->'ids' ? c.id::text)
       and (marker is null or case when newer then (c.last_message_at,c.id)>(marker,(a#>>'{cursor,id}')::uuid)
         else (c.last_message_at,c.id)<(marker,(a#>>'{cursor,id}')::uuid) end)
       order by case when newer then c.last_message_at end,case when newer then c.id end,c.last_message_at desc,c.id desc
       limit case when a?'ids' then null else 26 end) t;
     return result;
   end if;
   perform 1 from public.conversations c where c.id=cid and c.shop_id=m.shop_id and c.customer_id<>m.account_id for update;
   if not found then return null; end if;
   if op='send' then
     result:=staff_access.operate(m,'reply',a);
     if result is null then return null; end if;
     return (select jsonb_build_object('id',x.id,'sender_id',x.sender_id,'body',x.body,'created_at',x.created_at,'product_id',null)
       from staff_access.events e join public.messages x on x.id::text=e.subject
       where e.membership=m.id and e.request_id=(a->>'key')::uuid and e.operation='reply' and x.conversation_id=cid);
   elsif op='messages' then
     select coalesce(jsonb_agg(t),'[]') into result from (
      select x.id,x.body,x.created_at,case when x.sender_id=m.account_id then m.account_id::text else '' end sender_id,x.product_id
       from public.messages x where x.conversation_id=cid and
       (marker is null or case when newer then (x.created_at,x.id)>(marker,(a#>>'{cursor,id}')::uuid)
         else (x.created_at,x.id)<(marker,(a#>>'{cursor,id}')::uuid) end)
       order by case when newer then x.created_at end,case when newer then x.id end,x.created_at desc,x.id desc limit 26) t;
     return result;
   elsif op='flag' then
     insert into staff_access.inbox_state(membership,conversation_id,read_at,pinned_at,archived_at)
     values(m.id,cid,coalesce((a->>'read_at')::timestamptz,'epoch'),(a->>'pinned_at')::timestamptz,(a->>'archived_at')::timestamptz)
     on conflict(membership,conversation_id) do update set
       read_at=case when a->>'read_at'='epoch' then 'epoch'::timestamptz else greatest(inbox_state.read_at,excluded.read_at) end,
       pinned_at=case when a?'pinned_at' then excluded.pinned_at else inbox_state.pinned_at end,
       archived_at=case when a?'archived_at' then excluded.archived_at else inbox_state.archived_at end;
     return 'true'::jsonb;
   end if;
 end if;
 return null;
end $$;
revoke all on function public.staff_workspace_v1(uuid,text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.staff_workspace_v1(uuid,text,text,jsonb) to authenticated;
commit;
