-- Stop new placements first. Keep private status working for existing receipts.
begin;
drop function public.place_guest_order(uuid,jsonb,public.delivery_method,text,text,text,text);
-- For a clean install with no guest orders we can also remove lookup.
do $$ begin
 if not exists(select from guest_private.receipts) then
   drop function public.guest_order_status(text);
   drop function public.guest_budget(text);
   drop table guest_private.receipts, guest_private.budget;
   drop schema guest_private;
   -- Only restore NOT NULL if preflight confirmed it existed and no anonymous rows remain.
 end if;
end; $$;
notify pgrst,'reload schema';
commit;
