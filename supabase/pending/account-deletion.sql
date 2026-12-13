-- REVIEW DRAFT — NOT APPLIED, NEVER RUN. Account deletion data clean-up (owner
-- decisions, Dec 12 2026). Test only with synthetic accounts in an isolated database.
-- The app's delete flow is unchanged until this is approved, verified and wired in.
--
-- delete_account_data(user) is called by the server (service_role) just before the
-- sign-in is deleted. It:
--   * deletes saved addresses, wishlist items, chat pin/archive rows, and the user's
--     customer-side conversations with their messages;
--   * strips name, phone, address, note and the account link from the user's finished
--     orders (completed or cancelled), keeping number, date, items, quantities, totals
--     and status for the shop's records;
--   * leaves unfinished orders readable by the shop so delivery, refund or dispute can
--     be resolved, marks them, and strips them later (see purge function).
-- PROPOSED retention limit for review: 30 days after such an order is completed or
-- cancelled. Until a scheduler is approved, the purge runs whenever any account is
-- deleted and can be run by an admin.
-- Requires orders.customer_id to be optional (also part of guest-checkout.sql).

alter table public.orders alter column customer_id drop not null;
alter table public.orders add column if not exists customer_deleted_at timestamptz;

create or replace function public.strip_order_contact(p_order_id uuid)
 returns void language sql security definer set search_path to 'public' as $function$
  update public.orders
     set recipient_name = '', phone = '', township_id = null, address = null, note = null,
         customer_id = null, customer_deleted_at = coalesce(customer_deleted_at, now())
   where id = p_order_id;
$function$;

create or replace function public.purge_deleted_customer_orders(p_days int default 30)
 returns int language plpgsql security definer set search_path to 'public' as $function$
declare v_count int := 0; v_id uuid;
begin
  for v_id in
    select id from public.orders
     where customer_deleted_at is not null and customer_id is not null
       and status in ('completed','cancelled')
       and updated_at < now() - make_interval(days => greatest(p_days, 0))
  loop
    perform public.strip_order_contact(v_id); v_count := v_count + 1;
  end loop;
  return v_count;
end; $function$;

create or replace function public.delete_account_data(p_user_id uuid)
 returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare v_closed int := 0; v_open int := 0; v_id uuid;
begin
  -- Shop ownership must be resolved before automatic customer deletion is enabled.
  if exists (select 1 from public.shops where owner_id = p_user_id) then
    raise exception 'SHOP_OWNER_REVIEW_REQUIRED';
  end if;
  if p_user_id is null then raise exception 'INVALID_USER'; end if;
  delete from public.addresses where user_id = p_user_id;
  delete from public.wishlist_items where user_id = p_user_id;
  delete from public.conversation_states where user_id = p_user_id;
  delete from public.conversation_states where conversation_id in
    (select id from public.conversations where customer_id = p_user_id);
  delete from public.messages where conversation_id in
    (select id from public.conversations where customer_id = p_user_id);
  delete from public.conversations where customer_id = p_user_id;
  for v_id in select id from public.orders where customer_id = p_user_id and status in ('completed','cancelled') loop
    perform public.strip_order_contact(v_id); v_closed := v_closed + 1;
  end loop;
  update public.orders set customer_deleted_at = now()
   where customer_id = p_user_id and status not in ('completed','cancelled');
  get diagnostics v_open = row_count;
  perform public.purge_deleted_customer_orders();
  return jsonb_build_object('orders_stripped', v_closed, 'orders_retained_open', v_open);
end; $function$;

revoke all on function public.strip_order_contact(uuid) from public, anon, authenticated;
revoke all on function public.purge_deleted_customer_orders(int) from public, anon, authenticated;
revoke all on function public.delete_account_data(uuid) from public, anon, authenticated;
grant execute on function public.purge_deleted_customer_orders(int) to service_role;
grant execute on function public.delete_account_data(uuid) to service_role;

-- Still to decide and verify before rollout (see docs/account-deletion.md):
--   * shop owners: open orders, POS and stock history, shop phone/address, receipts;
--   * messages a shop owner wrote as the shop inside other customers' chats (kept);
--   * recipient_name is NOT NULL today, hence '' rather than null;
--   * photos in the private media bucket under {userId}/ (removed by the server, not SQL).
