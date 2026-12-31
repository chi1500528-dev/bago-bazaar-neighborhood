-- After chat-controls and staff-workspace. No bucket or allocation changes.
begin;
create table bm_chat.replies (
 mid uuid primary key references public.messages(id) on delete cascade,
 original uuid references public.messages(id) on delete set null,
 check(mid <> original)
);
create index on bm_chat.replies(original);
create table bm_chat.pins (
 thread uuid primary key references public.conversations(id) on delete cascade,
 mid uuid not null references public.messages(id) on delete cascade
);
alter table bm_chat.replies enable row level security;
alter table bm_chat.pins enable row level security;
revoke all on bm_chat.replies,bm_chat.pins from public,anon,authenticated,service_role;

-- Resolve, never snapshot, the visible excerpt. No contact identifiers or storage paths.
create function bm_chat.excerpt(viewer_id uuid,thread_id uuid,msg uuid) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('id',x.id,'text',left(x.body,96),'mime',f.mime)
 from public.messages x left join bm_chat.media f on f.mid=x.id
 where x.id=msg and x.conversation_id=thread_id
 and not exists(select from bm_chat.changes d where d.mid=x.id and removed is not null)
 and not exists(select from bm_chat.hidden h where h.viewer=viewer_id and h.mid=x.id)
 and not exists(select from bm_chat.history h where h.viewer=viewer_id and h.thread=thread_id and h.cleared>=x.created_at)
$$;
revoke all on function bm_chat.excerpt from public,anon,authenticated,service_role;

-- One shared pin per thread, independent of the per-person inbox order.
create function public.chat_context_v1(op text,c uuid,m uuid default null,ids uuid[] default '{}',
 target uuid default null,txt text default null,product uuid default null,member_id uuid default null,slug text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); result jsonb; sent public.messages;
begin
 if u is null or not bm_chat.allowed(u,c) or cardinality(ids)>500 then raise exception 'unavailable'; end if;
 if op='state' then
  return public.chat_action_v1('state',c,ids=>ids) || jsonb_build_object(
   'pin',(select bm_chat.excerpt(u,c,p.mid) from bm_chat.pins p where p.thread=c),
   'quotes',coalesce((select jsonb_object_agg(r.mid,bm_chat.excerpt(u,c,r.original))
      from bm_chat.replies r join public.messages x on x.id=r.mid
      where x.conversation_id=c and x.id=any(ids) and bm_chat.excerpt(u,c,x.id) is not null),'{}'));
 end if;
 perform 1 from public.conversations where id=c for update;
 if not bm_chat.allowed(u,c) then raise exception 'unavailable'; end if;
 if op in ('pin','unpin') then
   if bm_chat.excerpt(u,c,m) is null then raise exception 'unavailable'; end if;
   if op='pin' then
     insert into bm_chat.pins values(c,m) on conflict(thread) do update set mid=excluded.mid;
   else
     delete from bm_chat.pins where thread=c and mid=m;
   end if;
   return 'true';
 end if;
 if op is distinct from 'reply' or m is null or coalesce(length(trim(txt)),0) not between 1 and 2000
 then raise exception 'unavailable'; end if;
 -- Keep Staff idempotency, shop scope and audit logging in the existing Staff RPC.
 if member_id is not null then
   if product is not null then raise exception 'unavailable'; end if;
   -- A key previously used by ordinary Staff send must not retrofit a quote.
   if exists(select from staff_access.events e where e.membership=member_id and e.request_id=m
      and not exists(select from bm_chat.replies r where r.mid::text=e.subject and r.original=target))
   then raise exception 'unavailable'; end if;
   result:=public.staff_workspace_v1(member_id,slug,'send',jsonb_build_object('id',c,'key',m,'body',txt));
   if result->>'id' is null then raise exception 'unavailable'; end if;
   m:=(result->>'id')::uuid;
 else
   if public.can_access_conversation(c) is not true then raise exception 'unavailable'; end if;
   select * into sent from public.messages where id=m and conversation_id=c and sender_id=u;
   if not found then
     insert into public.messages(id,conversation_id,sender_id,body,product_id) values(m,c,u,txt,product)
       returning * into sent;
   elsif not exists(select from bm_chat.replies r where r.mid=m and r.original=target) then
     raise exception 'unavailable';
   end if;
   result:=jsonb_build_object('id',sent.id,'body',sent.body,'sender_id',u,'created_at',sent.created_at,'product_id',sent.product_id);
 end if;
 if exists(select from bm_chat.replies r where r.mid=m and r.original=target) then return result; end if;
 if bm_chat.excerpt(u,c,target) is null or not exists(
   select from public.messages where id=m and conversation_id=c and sender_id=u)
 then raise exception 'unavailable'; end if;
 insert into bm_chat.replies values(m,target);
 return result;
end $$;
revoke all on function public.chat_context_v1 from public,anon,authenticated,service_role;
grant execute on function public.chat_context_v1 to authenticated;

-- Only the server derives actor_id from a verified bearer. Advisory check is
-- repeated on POST. chat_media_v1('reserve') remains the atomic final arbiter.
create function public.chat_transfer_v1(actor_id uuid,c uuid,m uuid,op text,
 token uuid default null,target uuid default null,byte_count int default 1)
returns jsonb language plpgsql security definer set search_path='' as $$
declare files int; total bigint;
begin
 perform public.chat_media_v1(actor_id,c,m,'check');
 if op='commit' then
   perform public.chat_media_v1(actor_id,c,m,'commit',token=>token);
   if target is not null then
     if bm_chat.excerpt(actor_id,c,target) is null then raise exception 'unavailable'; end if;
     insert into bm_chat.replies values(m,target);
   end if;
   return 'true';
 end if;
 if op is distinct from 'check' or byte_count is null or byte_count not between 1 and 2097152 then raise exception 'unavailable'; end if;
 if exists(select from bm_chat.media where mid=m and actor=actor_id and thread=c) then return '{"committed":true}'; end if;
 if exists(select from bm_chat.history where thread=c and blocked) or
   (target is not null and bm_chat.excerpt(actor_id,c,target) is null) then raise exception 'unavailable'; end if;
 if exists(select from bm_chat.uploads where mid=m) then return '{"reason":"busy"}'; end if;
 if not exists(select from bm_chat.capacity where singleton and budget>0 and reviewed_at between now()-interval '7 days' and now())
 then return '{"reason":"paused"}'; end if;
 select count(*),coalesce(sum(bytes),0) into files,total from (
  select bytes from bm_chat.media where actor=actor_id and uploaded>now()-interval '1 day'
  union all select bytes from bm_chat.uploads where actor=actor_id and uploaded>now()-interval '1 day'
 ) f;
 if files>=30 or total+byte_count>12582912 then return '{"reason":"daily"}'; end if;
 if not bm_chat.admit(actor_id,byte_count) then return '{"reason":"capacity"}'; end if;
 return '{"available":true}';
end $$;
revoke all on function public.chat_transfer_v1 from public,anon,authenticated,service_role;
grant execute on function public.chat_transfer_v1 to service_role;
notify pgrst,'reload schema';
commit;
