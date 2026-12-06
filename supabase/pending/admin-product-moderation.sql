-- Review only. This file is outside the migrations directory and is not applied automatically.
-- Purpose: an administrator-controlled moderation state, separate from the merchant's
-- online visibility switch (products.is_active).
--
-- Compatibility: this file does NOT replace public.place_order. Online checkout is blocked
-- by a trigger on order_items, so it works with both the current place_order and the
-- pending Codex checkout-price-and-replay.sql version, in either rollout order.
-- POS sales (pos_checkout / pos_sale_items), stock, ledger and merchant editing are unchanged.
-- Existing products default to approved, so nothing disappears when this is applied.

begin;

alter table public.products
  add column if not exists is_approved boolean not null default true;

-- Merchants cannot set or change moderation; only administrators can.
create or replace function public.products_moderation_guard()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if public.has_role(auth.uid(), 'admin') then return new; end if;
  if tg_op = 'INSERT' then
    new.is_approved := true;
  else
    new.is_approved := old.is_approved;
  end if;
  return new;
end $$;
revoke execute on function public.products_moderation_guard() from public, anon, authenticated;

drop trigger if exists products_moderation_guard_trg on public.products;
create trigger products_moderation_guard_trg
  before insert or update on public.products
  for each row execute function public.products_moderation_guard();

-- Customer catalog: moderated products are not publicly readable.
-- Owner and admin read policies are unchanged, so merchant management and POS still see them.
drop policy if exists "products public read" on public.products;
create policy "products public read" on public.products for select to anon, authenticated
  using (is_active and is_approved and public.shop_is_public(shop_id));

-- Public images of moderated products are no longer served to the public.
create or replace function public.media_is_public(_path text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.products p where p.is_active and p.is_approved and public.shop_is_public(p.shop_id) and _path = any(p.images))
  or exists (select 1 from public.shops s where s.status='approved' and s.is_active and (s.logo_url=_path or s.cover_url=_path))
  or exists (select 1 from public.categories c where c.is_active and c.image_url=_path)
  or exists (select 1 from public.promotions pr where pr.is_active and pr.image_url=_path)
  or exists (select 1 from public.order_items oi where oi.image_url=_path and public.can_view_order(oi.order_id))
$$;

-- Online checkout: a moderated product can never be ordered, whichever place_order is live.
-- Raises the existing PRODUCT_UNAVAILABLE code; the whole order transaction rolls back.
create or replace function public.order_items_moderation_check()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_approved boolean;
begin
  -- Keep the moderation decision stable until the surrounding checkout commits.
  -- Both existing checkout definitions already take product FOR UPDATE locks;
  -- this also protects the check independently without changing their logic.
  select p.is_approved into v_approved from public.products p
    where p.id = new.product_id for share;
  if v_approved is false then
    raise exception 'PRODUCT_UNAVAILABLE';
  end if;
  return new;
end $$;
revoke execute on function public.order_items_moderation_check() from public, anon, authenticated;

drop trigger if exists order_items_moderation_check_trg on public.order_items;
create trigger order_items_moderation_check_trg
  before insert on public.order_items
  for each row execute function public.order_items_moderation_check();

commit;

-- Client rollback: leave the column, moderation decisions, policies and guards intact.
-- Never reset approval flags, delete products, or remove checkout restrictions merely
-- to roll back the UI. Both old and Codex checkout functions still work with this guard.
-- A failure before COMMIT rolls back this whole migration. After COMMIT, prefer a
-- reviewed forward fix. Any removal of enforcement needs separate owner approval and
-- a plan to prevent restricted products being republished or purchased.
