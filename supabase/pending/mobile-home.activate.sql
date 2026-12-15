-- Stage 2 only after the VPS serves the new Home. Never replace an admin banner.
-- Zero inserted rows means an existing Home placement needs manual review.
begin;
lock table public.promotions in share row exclusive mode;
insert into public.promotions(is_home_banner,image_url,title_my,title_en,subtitle_my,subtitle_en,link,is_active)
select true,'@desktop','ပဲခူးမှာ ဈေးဝယ်မယ်','Shop local in Bago','ဆိုင်များကြည့်ရန်','Explore shops','/?tab=shops',true
where not exists (select 1 from public.promotions where is_home_banner)
returning id;
commit;
