-- Deploy previous Staff UI first. No stored data to undo.
begin;
drop function public.staff_report_range_v1(uuid,text,date,date);
commit;
