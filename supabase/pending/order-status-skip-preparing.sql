-- Review only. This file is outside the migrations directory and is NOT applied.
-- Preview and the live site share one database: run it only after the owner approves the rollout.
--
-- Proposal: a shop may move a Confirmed order straight to its hand-over step.
--   confirmed + pickup    -> ready              (new)
--   confirmed + delivery  -> out_for_delivery   (new)
--   confirmed             -> preparing          (kept, so the current shop buttons keep working)
-- Everything else is copied unchanged from the live function (checked against the database
-- on 13 Dec 2026): who may act, pending -> confirmed/cancelled, preparing -> ready /
-- out_for_delivery / cancelled, ready / out_for_delivery -> completed, the customer's
-- pending-only cancellation, stock restoration on cancellation, and the history row.
-- No table, enum value or existing order/history row is changed; 'preparing' stays a valid status.
--
-- The only edited line is marked "-- CHANGED" below.
--
-- After rollout (separate approval): update merchantNextStatuses in src/lib/domain/rules.ts so the
-- shop sees "Mark ready for pickup" / "Send out for delivery" on a Confirmed order.
-- Rollback: re-run the function from
-- supabase/migrations/20261118042105_0ddc18a1-3e5a-4ba2-b2ed-c657ccc8e758.sql.

create or replace function public.update_order_status(p_order_id uuid, p_status order_status)
 returns void language plpgsql security definer set search_path to 'public' as $function$
declare
  v_o public.orders%rowtype; v_uid uuid := auth.uid(); v_is_owner boolean; v_is_admin boolean; v_ok boolean := false;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_o from public.orders where id = p_order_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  v_is_owner := exists(select 1 from public.shops where id = v_o.shop_id and owner_id = v_uid);
  v_is_admin := public.has_role(v_uid,'admin');
  if v_is_owner or v_is_admin then
    v_ok := (v_o.status = 'pending' and p_status in ('confirmed','cancelled'))
      or (v_o.status = 'confirmed' and (p_status in ('preparing','cancelled') or (v_o.delivery_method = 'pickup' and p_status = 'ready') or (v_o.delivery_method = 'delivery' and p_status = 'out_for_delivery'))) -- CHANGED
      or (v_o.status = 'preparing' and ((v_o.delivery_method = 'pickup' and p_status = 'ready') or (v_o.delivery_method = 'delivery' and p_status = 'out_for_delivery') or p_status = 'cancelled'))
      or (v_o.status in ('ready','out_for_delivery') and p_status = 'completed');
  elsif v_o.customer_id = v_uid then
    v_ok := v_o.status = 'pending' and p_status = 'cancelled';
  else
    raise exception 'FORBIDDEN';
  end if;
  if not v_ok then raise exception 'INVALID_TRANSITION'; end if;
  if p_status = 'cancelled' then
    perform 1 from public.products where id in (select product_id from public.order_items where order_id = v_o.id) order by id for update;
    perform set_config('bm.stock_reason','order_cancelled',true);
    perform set_config('bm.stock_ref', v_o.id::text, true);
    update public.products p set stock = p.stock + i.qty
      from (select product_id, sum(quantity) qty from public.order_items where order_id = v_o.id and product_id is not null group by 1) i
      where i.product_id = p.id;
    perform set_config('bm.stock_reason','',true);
    perform set_config('bm.stock_ref','',true);
  end if;
  update public.orders set status = p_status where id = v_o.id;
  insert into public.order_status_history(order_id, status, changed_by) values (v_o.id, p_status, v_uid);
end; $function$;
