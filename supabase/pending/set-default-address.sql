-- Review only. Run the reviewed migration as one transaction after approval.
-- Block concurrent address writers during duplicate cleanup and index creation.
lock table public.addresses in share row exclusive mode;

-- Preserve the address the current UI normally shows first: newest created
-- default wins. Use the ID as a tie-breaker; never delete saved addresses.
with ranked as (
  select id, row_number() over (partition by user_id order by created_at desc, id desc) as position
    from public.addresses where is_default
)
update public.addresses a set is_default = false
  from ranked r where r.id = a.id and r.position > 1;

create unique index addresses_one_default_per_user
  on public.addresses (user_id) where is_default;

create or replace function public.set_default_address(p_address_id uuid)
returns void
language plpgsql security invoker set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_uid::text, 140529));

  perform 1 from public.addresses where id = p_address_id and user_id = v_uid for update;
  if not found then raise exception 'ADDRESS_NOT_FOUND'; end if;

  -- The partial unique index is immediate. Clear the old default before
  -- setting the new one, under the same lock and transaction.
  update public.addresses set is_default = false
    where user_id = v_uid and is_default and id <> p_address_id;
  update public.addresses set is_default = true
    where user_id = v_uid and id = p_address_id and not is_default;
end;
$function$;

create or replace function public.save_customer_address(
  p_address_id uuid, p_label text, p_recipient_name text, p_phone text,
  p_township_id uuid, p_address text, p_default_action text
)
returns uuid
language plpgsql security invoker set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_first boolean := false;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_default_action is null or p_default_action not in ('keep', 'select', 'clear', 'first')
    or (p_address_id is null and p_default_action = 'clear')
    or (p_address_id is not null and p_default_action = 'first') then
    raise exception 'INVALID_DEFAULT_ACTION';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_uid::text, 140529));

  if p_address_id is null then
    if p_default_action = 'first' then
      v_first := not exists (select 1 from public.addresses where user_id = v_uid);
    end if;
    insert into public.addresses (user_id, label, recipient_name, phone, township_id, address)
      values (v_uid, p_label, p_recipient_name, p_phone, p_township_id, p_address)
      returning id into v_id;
  else
    update public.addresses
      set label = p_label, recipient_name = p_recipient_name, phone = p_phone,
          township_id = p_township_id, address = p_address,
          is_default = case when p_default_action = 'clear' then false else is_default end
      where id = p_address_id and user_id = v_uid returning id into v_id;
    if not found then raise exception 'ADDRESS_NOT_FOUND'; end if;
  end if;

  if p_default_action = 'select' or v_first then
    perform public.set_default_address(v_id);
  end if;
  return v_id;
end;
$function$;

revoke all on function public.set_default_address(uuid) from public, anon;
grant execute on function public.set_default_address(uuid) to authenticated;
revoke all on function public.save_customer_address(uuid, text, text, text, uuid, text, text) from public, anon;
grant execute on function public.save_customer_address(uuid, text, text, text, uuid, text, text) to authenticated;
