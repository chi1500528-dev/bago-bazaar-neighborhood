-- REVIEW ONLY. Not applied: preview and live use the same database.
-- Aggregate only; never returns follower IDs. Uses the existing public-shop visibility helper.
-- Rollback: drop function public.shop_follower_count(uuid).
create or replace function public.shop_follower_count(p_shop_id uuid)
returns bigint language sql stable security definer set search_path = public, pg_temp
as $$ select count(*) from public.shop_follows where shop_id = p_shop_id and public.shop_is_public(p_shop_id) $$;
revoke all on function public.shop_follower_count(uuid) from public;
grant execute on function public.shop_follower_count(uuid) to anon, authenticated;
-- Before applying: confirm shop_is_public hides inactive/unapproved shops, guest and
-- signed-in counts agree, and no personal data is exposed. UI remains omitted until rollout.
