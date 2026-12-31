-- Local review only. Requires chat-interactions. Inbox read/unread is independent:
-- sending, flagging an inbox row and scrolling past a message are not receipts.
begin;
create table bm_chat.seen (
  mid uuid primary key references public.messages(id) on delete cascade
);
alter table bm_chat.seen enable row level security;
revoke all on bm_chat.seen from public, anon, authenticated, service_role;

-- Return only the requesting sender's read IDs. Never disclose who read or when.
-- Use the existing state round-trip rather than adding a second polling loop.
create function public.chat_receipts_v1(op text, c uuid, ids uuid[], viewer uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  u uuid := auth.uid();
  customer uuid;
  current_state jsonb;
begin
  if u is null or viewer is distinct from u or c is null or ids is null
    or cardinality(ids)>500 or not bm_chat.allowed(u,c)
  then raise exception 'unavailable'; end if;

  if op='state' then
    current_state := public.chat_context_v1('state', c, ids=>ids);
    return current_state || jsonb_build_object('read_ids', coalesce((
      select jsonb_agg(x.id) from public.messages x join bm_chat.seen r on r.mid=x.id
      where x.conversation_id=c and x.id=any(ids) and x.sender_id=u
        and bm_chat.excerpt(u,c,x.id) is not null
    ),'[]'::jsonb));
  end if;
  if op is distinct from 'seen' then raise exception 'unavailable'; end if;
  select t.customer_id into strict customer from public.conversations t where t.id=c;
  -- The owner and all authorized employees are on the same side of the thread.
  insert into bm_chat.seen(mid)
    select x.id from public.messages x
    where x.conversation_id=c and x.id=any(ids)
      and (u=customer) <> (x.sender_id=customer)
      and bm_chat.excerpt(u,c,x.id) is not null
    on conflict do nothing;
  return 'true'::jsonb;
end $$;
revoke all on function public.chat_receipts_v1 from public, anon, authenticated, service_role;
grant execute on function public.chat_receipts_v1 to authenticated;
notify pgrst,'reload schema';
commit;
