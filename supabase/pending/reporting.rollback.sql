-- Stop adjusted sales first. Preserve all snapshots, recorded totals and shifts.
begin;
revoke execute on function public.shop_reporting(uuid,text,jsonb) from authenticated;
drop trigger bm_report_ticket on public.pos_sales;
drop trigger bm_report_category on public.pos_sale_items;
drop trigger bm_report_online_category on public.order_items;
commit;
