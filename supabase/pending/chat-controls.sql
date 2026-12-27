-- After staff-workspace. No changes to legacy grants or owner/Staff RPC signatures.
begin;
create schema bm_chat;
revoke all on schema bm_chat from public,anon,authenticated,service_role;
create table bm_chat.history (
 viewer uuid, thread uuid references public.conversations on delete cascade,
 cleared timestamptz, blocked boolean not null default false, primary key(viewer,thread)
);
create table bm_chat.hidden(viewer uuid, mid uuid references public.messages on delete cascade, primary key(viewer,mid));
create table bm_chat.changes(mid uuid primary key references public.messages on delete cascade, edited timestamptz, removed timestamptz);
create table bm_chat.reports(viewer uuid,mid uuid references public.messages,reported timestamptz default now(), evidence text,primary key(viewer,mid));
-- Compact private blobs. Commit bytes and message together. No public object identifiers.
create table bm_chat.media(
 mid uuid primary key references public.messages on delete cascade,
 actor uuid not null, uploaded timestamptz not null default now(),
 mime text not null check(mime in ('image/jpeg','video/mp4','audio/mp4')),
 payload bytea not null check(octet_length(payload) between 1 and 2097152),
 source_hash text not null
);
create index on bm_chat.media(actor,uploaded);
revoke all on all tables in schema bm_chat from public,anon,authenticated,service_role;

create function bm_chat.allowed(u uuid,c uuid) returns boolean language sql stable
 set search_path='' as $$
 select exists(select from public.conversations t join public.shops s on s.id=t.shop_id
 join auth.users a on a.id=u and a.deleted_at is null and (a.banned_until is null or a.banned_until<=now())
 where t.id=c and (u=t.customer_id or u=s.owner_id or (
 a.email_confirmed_at is not null and s.is_active and s.status='approved' and exists(
 select from staff_access.members m where m.account_id=u and m.shop_id=s.id and m.owner_id=s.owner_id and m.active and 'chat'=any(m.tools)))))
$$;
-- Lock identity, including against old direct conversation updates.
create function bm_chat.guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='conversations' then
  if (old.shop_id,old.customer_id,old.id) is distinct from (new.shop_id,new.customer_id,new.id) then raise exception 'immutable conversation'; end if;
 else
  perform 1 from public.conversations where id=new.conversation_id for update;
  if exists(select from bm_chat.history where thread=new.conversation_id and blocked) then raise exception 'unavailable'; end if;
 end if;
 return new;
end $$;
create trigger chat_identity before update on public.conversations for each row execute function bm_chat.guard();
create trigger chat_block before insert on public.messages for each row execute function bm_chat.guard();

create function public.chat_action_v1(op text,c uuid default null,m uuid default null,txt text default null,ids uuid[] default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); r public.messages; h bm_chat.history; t public.conversations;
begin
 if u is null or cardinality(ids)>500 then raise exception 'unavailable'; end if;
 if op='clears' then
  return jsonb_build_object('before',coalesce((select jsonb_object_agg(thread,cleared) from bm_chat.history where viewer=u and cleared is not null and bm_chat.allowed(u,thread)),'{}'),
    'masked',coalesce((select jsonb_object_agg(cv.id,cv.last_message_at) from bm_chat.hidden h2 join public.messages x on x.id=h2.mid
    join public.conversations cv on cv.id=x.conversation_id and cv.last_message_at=x.created_at where h2.viewer=u and bm_chat.allowed(u,cv.id)),'{}'));
 end if;
 if not bm_chat.allowed(u,c) then raise exception 'unavailable'; end if;
 select * into h from bm_chat.history where viewer=u and thread=c;
 if op='state' then
  return jsonb_build_object('blocked',coalesce(h.blocked,false),'cleared',h.cleared,'items',coalesce((
   select jsonb_object_agg(x.id,jsonb_build_object('edited',d.edited,'removed',d.removed,'hidden',z.mid is not null,
    'body',case when d.edited is not null and d.removed is null and z.mid is null then x.body end,
    'mime',case when d.removed is null then f.mime end))
   from public.messages x left join bm_chat.changes d on d.mid=x.id left join bm_chat.hidden z on z.viewer=u and z.mid=x.id
   left join bm_chat.media f on f.mid=x.id where x.conversation_id=c and x.id=any(ids)
   and (z.mid is not null or f.mid is not null or d.mid is not null)),'{}'));
 end if;
 select * into strict t from public.conversations where id=c for update;
 if op='clear' then
  insert into bm_chat.history(viewer,thread,cleared) values(u,c,clock_timestamp())
   on conflict(viewer,thread) do update set cleared=excluded.cleared;
 elsif op in ('block','unblock') and u in(t.customer_id,(select owner_id from public.shops where id=t.shop_id)) then
  insert into bm_chat.history(viewer,thread,blocked) values(u,c,op='block')
   on conflict(viewer,thread) do update set blocked=excluded.blocked;
 else
  select * into strict r from public.messages where id=m and conversation_id=c for update;
  if op='hide' then insert into bm_chat.hidden values(u,m) on conflict do nothing;
  elsif op='report' and u<>r.sender_id then
   insert into bm_chat.reports(viewer,mid,evidence) values(u,m,r.body) on conflict do nothing;
  elsif op in ('edit','unsend') and r.sender_id=u and clock_timestamp()<r.created_at+interval '15 minutes'
    and not exists(select from bm_chat.changes where mid=m and removed is not null) then
   if op='edit' then
    if coalesce(length(trim(txt)),0) not between 1 and 2000 or exists(select from bm_chat.media where mid=m) then raise exception 'invalid text'; end if;
    insert into bm_chat.changes(mid,edited) values(m,now()) on conflict(mid) do update set edited=now();
    update public.messages set body=trim(txt) where id=m;
   else
    insert into bm_chat.changes(mid,removed) values(m,now()) on conflict(mid) do update set removed=now();
    update public.messages set body='[Removed]',product_id=null where id=m;
   end if;
   if m=(select id from public.messages where conversation_id=c order by created_at desc,id desc limit 1) then
    update public.conversations set last_message=(select left(body,200) from public.messages where id=m) where id=c;
   end if;
  else raise exception 'unavailable'; end if;
 end if;
 return 'true';
end $$;
revoke all on function public.chat_action_v1 from public,anon,authenticated,service_role;
grant execute on function public.chat_action_v1 to authenticated;
create function public.chat_media_v1(actor_id uuid,c uuid,m uuid,op text,kind text default null,content text default null,digest text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare b bytea; n int; total bigint;
begin
 if not bm_chat.allowed(actor_id,c) then raise exception 'unavailable'; end if;
 if op='read' then
  return (select jsonb_build_object('type',f.mime,'data',encode(f.payload,'base64')) from bm_chat.media f join public.messages x on x.id=f.mid
   where x.conversation_id=c and f.mid=m and not exists(select from bm_chat.changes where mid=m and removed is not null)
   and not exists(select from bm_chat.hidden where viewer=actor_id and mid=m)
   and not exists(select from bm_chat.history where viewer=actor_id and thread=c and cleared>=x.created_at));
 end if;
 if op='check' then return 'true'; end if;
 if op is distinct from 'write' then raise exception 'unavailable'; end if;
 perform pg_advisory_xact_lock(hashtextextended(actor_id::text,433));
 if exists(select from bm_chat.media f join public.messages x on x.id=f.mid where f.mid=m and x.conversation_id=c and f.actor=actor_id and f.source_hash=digest) then return 'true'; end if;
 b:=decode(content,'base64');
 select count(*),sum(octet_length(payload)) into n,total from bm_chat.media where actor=actor_id and uploaded>now()-interval '1 day';
 if n>=30 or coalesce(total,0)+octet_length(b)>12582912 then raise exception 'limit'; end if;
 insert into public.messages(id,conversation_id,sender_id,body) values(m,c,actor_id,case kind when 'image/jpeg' then '[Photo]' when 'audio/mp4' then '[Voice]' else '[Video]' end);
 insert into bm_chat.media(mid,actor,mime,payload,source_hash) values(m,actor_id,kind,b,digest);
 return 'true';
end $$;
revoke all on function public.chat_media_v1 from public,anon,authenticated,service_role;
grant execute on function public.chat_media_v1 to service_role;
revoke all on all functions in schema bm_chat from public,anon,authenticated,service_role;
commit;
