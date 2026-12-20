-- Pending. Owner-only extension. No historical updates or changes to existing grants.
begin;
create schema bm_reports;
alter table public.pos_sales add column ticket_details jsonb;
revoke all on schema bm_reports from public,anon,authenticated;
create table bm_reports.shifts(
 id uuid primary key default gen_random_uuid(), shop uuid not null references public.shops,
 opened timestamptz not null default clock_timestamp(), closed timestamptz,
 opening int not null check(opening>=0), counted int check(counted>=0), expected bigint);
create unique index one_open on bm_reports.shifts(shop) where closed is null;
create table bm_reports.tickets(
 sale uuid primary key references public.pos_sales, shift_id uuid references bm_reports.shifts,
 options jsonb, discount int, tax int, cashier text);
create table bm_reports.categories(line uuid primary key, category text);
revoke all on all tables in schema bm_reports from public,anon,authenticated;

create function bm_reports.snapshot() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='pos_sales' then
  perform pg_advisory_xact_lock(hashtextextended(new.shop_id::text,812));
  insert into bm_reports.tickets(sale,shift_id,cashier)
  select new.id,(select id from bm_reports.shifts where shop=new.shop_id and closed is null),
    case when s.owner_id=new.created_by then 'Owner' else (select display_name from staff_access.members where shop_id=s.id and account_id=new.created_by and owner_id=s.owner_id) end
  from public.shops s where s.id=new.shop_id;
 else
  insert into bm_reports.categories select new.id,c.name from public.products p join public.shop_categories c on c.id=p.shop_category_id and c.shop_id=p.shop_id where p.id=new.product_id;
 end if;
 return new;
end $$;
create trigger bm_report_ticket after insert on public.pos_sales for each row execute function bm_reports.snapshot();
create trigger bm_report_category after insert on public.pos_sale_items for each row execute function bm_reports.snapshot();
create trigger bm_report_online_category after insert on public.order_items for each row execute function bm_reports.snapshot();

create function public.shop_reporting(p_shop uuid, op text, args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 z bm_reports.shifts; receipt jsonb; opt jsonb; base int; gross int; net int; d int; v_tax int; paid int; tender int;
 lo timestamptz; hi timestamptz; ticket uuid; previous jsonb;
begin
 if auth.uid() is null or not exists(select 1 from public.shops where id=p_shop and owner_id=auth.uid()) then raise exception 'DENIED'; end if;
 if op='sell' then
  opt:=args->'extras'; base:=(opt->>'base')::int;
  if base is null or base<1 or length(opt->>'modifier')>60 or (opt->>'amount')::int<0
   or ((opt->>'amount')::int>0 and nullif(trim(opt->>'modifier'),'') is null)
   or (opt->>'discount')::numeric not between 0 and 99.99 or (opt->>'rate')::numeric not between 0 and 100 then raise exception 'INVALID'; end if;
  gross:=base+coalesce((opt->>'amount')::int,0);
  d:=round(gross*coalesce((opt->>'discount')::numeric,0)/100);
  net:=gross-d;v_tax:=round(net*coalesce((opt->>'rate')::numeric,0)/100);paid:=net+v_tax;
  tender:=(args->>'cash')::int;
  if paid<=0 or paid is distinct from (args->>'expectedTotal')::int or tender<paid or (tender is not null and args->>'payment'<>'cash') then raise exception 'INVALID_TOTAL'; end if;
  receipt:=public.pos_checkout(p_shop,args->'items',args->>'payment',null,base,args->>'key');
  ticket:=(receipt->>'sale_id')::uuid;
  if (receipt->>'replayed')::boolean then
    select options into previous from bm_reports.tickets where sale=ticket;
    if previous is distinct from (opt||jsonb_build_object('cash',tender)) then raise exception 'IDEMPOTENCY_MISMATCH'; end if;
  else
    update bm_reports.tickets set options=opt||jsonb_build_object('cash',tender),discount=case when opt->>'discount' is not null then d end,tax=case when opt->>'rate' is not null then v_tax end where sale=ticket;
    if not found then raise exception 'NO_SNAPSHOT'; end if;
    update public.pos_sales set total=paid,ticket_details=opt||jsonb_build_object('discountValue',d,'taxValue',v_tax),cash_received=tender,change_due=tender-paid where id=ticket;
  end if;
  return receipt||jsonb_build_object('total',paid,'change_due',tender-paid);
 elsif op in ('open','close') then
  perform pg_advisory_xact_lock(hashtextextended(p_shop::text,812));
  if args->>'cash' is null then raise exception 'CASH_REQUIRED'; end if;
  if op='open' then
   insert into bm_reports.shifts(shop,opening) values(p_shop,(args->>'cash')::int);
  else
   select * into strict z from bm_reports.shifts where shop=p_shop and id=(args->>'id')::uuid and closed is null for update;
   update bm_reports.shifts set closed=clock_timestamp(),counted=(args->>'cash')::int,
    expected=z.opening+(select coalesce(sum(s.total),0) from public.pos_sales s join bm_reports.tickets t on t.sale=s.id where t.shift_id=z.id and s.status='completed' and s.payment_method='cash') where id=z.id;
  end if;
  return 'true';
 elsif op<>'read' or op is null then raise exception 'INVALID'; end if;
 lo:=(args->>'start')::date::timestamp at time zone 'Asia/Yangon';
 hi:=((args->>'end')::date+1)::timestamp at time zone 'Asia/Yangon';
 if lo is null or hi is null or hi<=lo or hi-lo>interval '367 days' then raise exception 'INVALID_RANGE'; end if;
 return jsonb_build_object('shifts',(select coalesce(jsonb_agg(to_jsonb(z1) order by opened desc),'[]') from bm_reports.shifts z1 where shop=p_shop and (closed is null or opened<hi and closed>=lo)),
 'online',(select coalesce(jsonb_agg(jsonb_build_object('name',i.name,'qty',i.quantity,'amount',i.line_total,'category',c.category,'cost',l.unit_cost)),'[]')
 from public.orders o join public.order_items i on i.order_id=o.id
 left join bm_reports.categories c on c.line=i.id left join public.sale_line_costs l on l.line_type='order' and l.line_id=i.id
 cross join lateral (select coalesce((select max(h.created_at) from public.order_status_history h where h.order_id=o.id and h.status='completed'),o.updated_at) as done) d
 where o.shop_id=p_shop and o.status='completed' and d.done>=lo and d.done<hi),
 'sales',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'number',s.sale_number,'method',s.payment_method,'paid',s.total,'net',s.total-coalesce(t.tax,0),'tax',t.tax,'discount',t.discount,'options',t.options,'cashier',t.cashier,'actor',s.created_by,'shift',t.shift_id,
 'items',(select jsonb_agg(jsonb_build_object('name',i.name,'qty',i.quantity,'amount',i.line_total,'category',c.category,'cost',l.unit_cost) order by i.id) from public.pos_sale_items i left join bm_reports.categories c on c.line=i.id left join public.sale_line_costs l on l.line_type='pos' and l.line_id=i.id where i.sale_id=s.id)) order by s.created_at desc),'[]') from public.pos_sales s left join bm_reports.tickets t on t.sale=s.id where s.shop_id=p_shop and s.status='completed' and s.created_at>=lo and s.created_at<hi));
end $$;
revoke all on function public.shop_reporting(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.shop_reporting(uuid,text,jsonb) to authenticated;
commit;
