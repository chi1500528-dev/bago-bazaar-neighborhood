-- Pending approval. Apply once before enabling the new mobile client.
-- Existing clients cannot distinguish the new placement. Coordinate the seed with rollout.
begin;
create table public.shop_follows (
  user_id uuid not null references auth.users(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  primary key(user_id,shop_id)
);
create index shop_follows_shop on public.shop_follows(shop_id);
alter table public.shop_follows enable row level security;
revoke all on public.shop_follows from public, anon, authenticated;
grant select, insert, delete on public.shop_follows to authenticated;
create policy "own visible follows" on public.shop_follows for select to authenticated
  using (user_id=(select auth.uid()) and public.shop_is_public(shop_id));
create policy "follow public shops" on public.shop_follows for insert to authenticated
  with check (user_id=(select auth.uid()) and public.shop_is_public(shop_id));
create policy "unfollow own shops" on public.shop_follows for delete to authenticated
  using (user_id=(select auth.uid()));

-- Promotions already enforces admin writes and public scheduling. For this
-- placement only the two subtitle fields are the localized button labels.
alter table public.promotions add column is_home_banner boolean not null default false,
  add constraint home_banner_image check (not is_home_banner or
    (image_url is not null and (image_url='@desktop' or
      image_url ~ '^home-banners/[0-9a-f-]{36}/[0-9a-f-]{36}[.](webp|png|jpeg)$')));
-- Existing own-folder rules cannot write this prefix. Never overwrite shared images.
create policy "admin home banner uploads" on storage.objects for insert to authenticated
  with check (bucket_id='media' and public.has_role((select auth.uid()),'admin')
    and (storage.foldername(name))[2]=(select auth.uid())::text
    and name ~ '^home-banners/[0-9a-f-]{36}/[0-9a-f-]{36}[.](webp|png|jpeg)$'
    and (metadata is null or (metadata->>'mimetype' in ('image/webp','image/png','image/jpeg')
      and (metadata->>'size')::bigint between 1 and 15728640)));
insert into public.promotions(is_home_banner,image_url,title_my,title_en,subtitle_my,subtitle_en,link,is_active)
values(true,'@desktop','ပဲခူးမှာ ဈေးဝယ်မယ်','Shop local in Bago','ဆိုင်များကြည့်ရန်','Explore shops','/?tab=shops',true);
commit;
