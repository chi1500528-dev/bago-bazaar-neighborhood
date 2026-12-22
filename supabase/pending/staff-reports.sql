-- Pending, after staff-access.sql and reporting.sql. Read-only, no owner RPC changes.
begin;
create function public.staff_report_range_v1(
  p_membership uuid, p_slug text, p_start date, p_end date
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  sid uuid;
  lo timestamptz;
  hi timestamptz;
begin
  select s.id into sid
    from staff_access.members m join public.shops s on s.id=m.shop_id and s.owner_id=m.owner_id
   where m.id=p_membership and m.account_id=auth.uid() and m.active
     and 'reports'=any(m.tools) and s.slug=p_slug and s.status='approved' and s.is_active
   for share of m,s;
  if not found then return null; end if;
  if p_start is null or p_end is null or not isfinite(p_start) or not isfinite(p_end)
     or p_end < p_start or p_end-p_start>366 then raise exception 'INVALID_RANGE'; end if;
  lo:=p_start::timestamp at time zone 'Asia/Yangon';
  hi:=(p_end+1)::timestamp at time zone 'Asia/Yangon';

  -- Project only reporting fields. Never serialize raw tickets, options, orders or user IDs.
  return jsonb_build_object(
    'sales',(select coalesce(jsonb_agg(jsonb_build_object(
      'number',s.sale_number,'at',s.created_at,'method',s.payment_method,
      'paid',s.total,'net',s.total-coalesce(t.tax,0),'tax',t.tax,'discount',t.discount,
      'actor',s.cashier_key,'cashier',t.cashier,
      'options',case when t.options is not null then jsonb_build_object(
        'modifier',t.options->>'modifier','amount',(t.options->>'amount')::numeric,
        'rate',(t.options->>'rate')::numeric,'discount',(t.options->>'discount')::numeric) end,
      'items',(select jsonb_agg(jsonb_build_object('name',i.name,'amount',i.line_total,
        'qty',i.quantity,'category',c.category) order by i.id)
        from public.pos_sale_items i left join bm_reports.categories c on c.line=i.id
        where i.sale_id=s.id)) order by s.created_at desc,s.sale_number desc),'[]')
      from (select p.id,p.sale_number,p.created_at,p.payment_method,p.total,
        case when p.created_by is not null then dense_rank() over(order by p.created_by)::text end cashier_key
        from public.pos_sales p where p.shop_id=sid and p.status='completed'
        and p.created_at>=lo and p.created_at<hi) s
      left join bm_reports.tickets t on t.sale=s.id),
    'orders',(select coalesce(jsonb_agg(jsonb_build_object(
      'number',o.order_no,'at',d.done,'method',o.delivery_method,
      'items',(select jsonb_agg(jsonb_build_object('name',i.name,'amount',i.line_total,
        'qty',i.quantity,'category',c.category) order by i.id)
        from public.order_items i left join bm_reports.categories c on c.line=i.id
        where i.order_id=o.id)) order by d.done desc,o.order_no desc),'[]')
      from public.orders o cross join lateral (
        select coalesce(max(h.created_at),o.updated_at) done from public.order_status_history h
        where h.order_id=o.id and h.status='completed') d
      where o.shop_id=sid and o.status='completed' and d.done>=lo and d.done<hi),
    'shifts',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',z.opened,'opened',z.opened,'closed',z.closed,'opening',z.opening,
      'expected',z.expected,'counted',z.counted) order by z.opened desc),'[]')
      from bm_reports.shifts z where z.shop=sid and (z.closed is null or z.opened<hi and z.closed>=lo))
  );
end $$;
revoke all on function public.staff_report_range_v1(uuid,text,date,date) from public,anon,authenticated,service_role;
grant execute on function public.staff_report_range_v1(uuid,text,date,date) to authenticated;
commit;
