-- Only after exporting shop_follows and the Home promotions for recovery.
-- Coordinate with a client rollback. No storage objects are removed.
begin;
drop policy "admin home banner uploads" on storage.objects;
delete from public.promotions where is_home_banner;
alter table public.promotions drop constraint home_banner_image, drop column is_home_banner;
drop table public.shop_follows;
commit;
