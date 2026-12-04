-- Review draft. Existing callers continue using the addresses table until the
-- RPC is approved and wired. Move all default selectors to this RPC together.
create or replace function public.set_default_address(p_address_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  -- Serialize competing selections for a single account, including when it
  -- starts with no default. Existing RLS still controls every row read/write.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text, 140529));
  perform 1 from public.addresses where id = p_address_id and user_id = uid for update;
  if not found then
    raise exception 'ADDRESS_NOT_FOUND';
  end if;

  update public.addresses
    set is_default = (id = p_address_id)
    where user_id = uid and is_default is distinct from (id = p_address_id);
end;
$$;

revoke execute on function public.set_default_address(uuid) from public;
grant execute on function public.set_default_address(uuid) to authenticated;
