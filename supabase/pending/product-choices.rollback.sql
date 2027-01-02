-- Empty-install rollback only. Keep guards and snapshots after adoption.
begin;
lock table public.products in access exclusive mode;
do $$
declare r record;
begin
 if exists(select from bm_choices.config) or exists(select from bm_choices.addons) then
  raise exception 'Retain choices and guards. Disable new editing and use a compatible client.';
 end if;
 for r in select * from bm_choices.saved loop
  if r.patched is distinct from pg_get_functiondef(r.signature::regprocedure) then raise exception 'Function drift'; end if;
  execute r.original;
 end loop;
end $$;
drop trigger choices_guard on public.products;
drop trigger parent_code on public.products;
drop function public.product_choices_v1(text,uuid,jsonb);
alter table public.products drop column has_choices, drop column has_variants;
alter table public.order_items drop column selection;
alter table public.pos_sale_items drop column selection;
drop schema bm_choices cascade;
notify pgrst,'reload schema';
commit;
