-- Revert UI first. Keep private inbox marks for recovery.
begin;
drop function public.staff_workspace_v1(uuid,text,text,jsonb);
do $patch$
declare
  src text:=pg_get_functiondef('public.staff_access_v1(text,jsonb)'::regprocedure);
  old text:=$s$if tool not in ('orders','pos','manage','products','stock','reports','chat') then$s$;
  replacement text:=$s$if tool not in ('orders','pos','manage','products','stock','reports','chat','adjust') then$s$;
begin
  if position(replacement in src)=0 then raise exception 'Unexpected staff dispatcher'; end if;
  execute replace(src,replacement,old);
end $patch$;


update staff_access.members set tools=array_remove(tools,'adjust') where 'adjust'=any(tools);
alter table staff_access.members drop constraint members_tools_check,
 add constraint members_tools_check check (tools <@ array['pos','manage','products','stock','reports','chat']);
commit;
