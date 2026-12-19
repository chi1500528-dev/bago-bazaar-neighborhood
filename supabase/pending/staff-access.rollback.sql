-- Remove access while retaining private memberships.
begin;
revoke all on function public.staff_access_v1(text,jsonb) from public,anon,authenticated,service_role;
drop function public.staff_access_v1(text,jsonb);
drop function staff_access.operate(staff_access.members,text,jsonb);
drop function staff_access.sell(uuid,jsonb,text,integer,integer,text);
notify pgrst,'reload schema';
commit;
