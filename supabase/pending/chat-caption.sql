-- Apply after chat-r2.sql. Only the server may bind a caption to a pending ticket.
begin;
create function public.chat_caption_v1(actor_id uuid,c uuid,m uuid,op text,token uuid,
 target uuid,caption text,use_r2 boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if op is distinct from 'commit' or use_r2 is null or caption is null
    or length(btrim(caption)) not between 1 and 1900
    or not bm_chat.allowed(actor_id,c) then raise exception 'unavailable'; end if;
 perform pg_advisory_xact_lock(hashtextextended(m::text,433));
 if not exists(select from bm_chat.uploads u where u.mid=m and u.thread=c and u.actor=actor_id
    and u.ticket=token and u.provider=case when use_r2 then 'r2' else 'supabase' end
    and not u.cleaning) then raise exception 'unavailable'; end if;
 -- Reuse all existing participant, reply, object and reservation checks.
 if use_r2 then
   result:=public.chat_r2_v1(actor_id,c,m,'commit',token,target);
 else
   result:=public.chat_transfer_v1(actor_id,c,m,'commit',token,target);
 end if;
 if result is distinct from 'true'::jsonb then raise exception 'unavailable'; end if;
 update public.messages x set body=x.body||chr(10)||caption
  where x.id=m and x.conversation_id=c and x.sender_id=actor_id
    and x.body in ('[Photo]','[Video]','[Voice]');
 if not found then raise exception 'unavailable'; end if;
 return result;
end $$;
revoke all on function public.chat_caption_v1 from public, anon, authenticated, service_role;
grant execute on function public.chat_caption_v1 to service_role;
notify pgrst,'reload schema';
commit;
