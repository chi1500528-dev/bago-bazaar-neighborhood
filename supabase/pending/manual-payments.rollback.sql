begin;
lock table public.orders in access exclusive mode;
lock table bm_pay.objects,bm_pay.methods,bm_pay.reviewers in access exclusive mode;
do $$
declare r record;
begin
 if exists(select from bm_pay.objects where state<>'deleted') or exists(select from bm_pay.payments) or exists(select from bm_pay.methods) or exists(select from bm_pay.reviewers) then raise exception 'Retain financial history';end if;
 for r in select * from bm_pay.saved loop
  if pg_get_functiondef(r.sig::regprocedure)<>r.patched then raise exception 'Drift';end if;
  execute r.original;
 end loop;
end $$;
drop trigger bm_pay_revoke on staff_access.members;
drop trigger bm_pay_cancel on public.orders;
drop function public.evidence_v1(uuid,text,text,jsonb),public.shop_pay_v1(text,uuid,jsonb),public.order_pay_v1(uuid,text,jsonb),public.guest_pay_v1(text,text,jsonb);
drop schema bm_pay cascade;
notify pgrst,'reload schema';
commit;
