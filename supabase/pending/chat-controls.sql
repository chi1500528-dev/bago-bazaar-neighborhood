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
-- The bucket is provisioned separately through Storage. Deny direct client access
-- even if an unrelated permissive policy would otherwise match this bucket.
create policy bago_chat_private on storage.objects as restrictive for all to anon,authenticated
 using (bucket_id <> 'chat-private') with check (bucket_id <> 'chat-private');
create policy bago_chat_bucket on storage.buckets as restrictive for all to anon,authenticated
 using (id <> 'chat-private') with check (id <> 'chat-private');

-- An operator must allocate headroom based on organization-wide usage. A stale
-- review, zero allowance or missing row pauses new files only. No automatic purge.
create table bm_chat.capacity (
 singleton boolean primary key default true check(singleton),
 budget bigint not null default 0 check(budget between 0 and 134217728),
 other_project_bytes bigint not null default 0 check(other_project_bytes>=0),
 reviewed_at timestamptz
);
insert into bm_chat.capacity default values;
create table bm_chat.uploads (
 mid uuid primary key, actor uuid not null, thread uuid not null,
 uploaded timestamptz not null default clock_timestamp(),
 mime text not null check(mime in ('image/jpeg','video/mp4','audio/mp4')),
 bytes int not null check(bytes between 1 and 2097152),
 source_hash text not null check(source_hash ~ '^[0-9a-f]{64}$'),
 checksum text not null check(checksum ~ '^[0-9a-f]{64}$'),
 ticket uuid unique not null default gen_random_uuid(),
 cleaning boolean not null default false
);
-- A committed message and its immutable reference outlive personal deletion
-- and unsend. Report rows retain a reference to the same message.
create table bm_chat.media (
 like bm_chat.uploads including constraints including indexes including defaults,
 foreign key(mid) references public.messages(id)
);
alter table bm_chat.media drop column cleaning;
create index on bm_chat.media(actor,uploaded);
create index on bm_chat.uploads(actor,uploaded);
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
-- Count in-flight and failed-but-unreconciled files too. Only reservations
-- serialize on this lock. It never spans a Storage request or a text send.
create function bm_chat.admit(sender uuid, incoming int) returns boolean
language plpgsql set search_path='' as $$
declare cap bm_chat.capacity; used bigint; items bigint; daily bigint; files bigint;
  elsewhere bigint; stray bigint; unknown_size boolean;
begin
 if current_setting('transaction_isolation') <> 'read committed' then return false; end if;
 perform pg_advisory_xact_lock(482516, 1);
 select * into cap from bm_chat.capacity where singleton for share;
 if not found or cap.budget=0 or cap.reviewed_at is null
    or cap.reviewed_at not between now()-interval '7 days' and now()
    or pg_database_size(current_database()) >= 300000000 then return false; end if;
 with ledger as (
   select actor, uploaded, bytes from bm_chat.media
   union all select actor, uploaded, bytes from bm_chat.uploads
 )
 select count(*),coalesce(sum(bytes),0),
   count(*) filter(where actor=sender and uploaded>now()-interval '1 day'),
   coalesce(sum(bytes) filter(where actor=sender and uploaded>now()-interval '1 day'),0)
 into items,used,files,daily from ledger;
 if files>=30 or daily+incoming>12582912 or items>=8192 or used+incoming>cap.budget then
   return false;
 end if;
 -- Count all other objects, including untracked chat objects left by e.g.
 -- a late response. Never rely on client sizes or treat unknown usage as zero.
 with objects as (
   select o.bucket_id,case when o.metadata->>'size' ~ '^[0-9]+$' then (o.metadata->>'size')::bigint end size
   from storage.objects o where o.bucket_id<>'chat-private' or (
     not exists(select from bm_chat.media f where o.name='v1/'||f.ticket::text)
     and not exists(select from bm_chat.uploads f where o.name='v1/'||f.ticket::text))
 )
 select coalesce(sum(size),0),coalesce(sum(size) filter(where bucket_id='chat-private'),0),
   count(*)<>count(size) into elsewhere,stray,unknown_size from objects;
 return not unknown_size and used+incoming+stray<=cap.budget
   and used+incoming+elsewhere+cap.other_project_bytes<=700000000;
end $$;

create function public.chat_media_v1(actor_id uuid,c uuid,m uuid,op text,kind text default null,
 byte_count int default null,digest text default null,sha text default null,token uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare pending bm_chat.uploads; done bm_chat.media;
begin
 -- Compensation is service-only, tied to the exact attempt and safe even
 -- after permission loss. Never remove an object on an ambiguous commit.
 if op in ('abort','released') then
   select * into pending from bm_chat.uploads where mid=m and actor=actor_id and thread=c and ticket=token for update;
   if not found then
     if exists(select from bm_chat.media where mid=m and actor=actor_id and thread=c and ticket=token)
       then return '"committed"'; end if;
     return '"unknown"';
   end if;
   if op='abort' then
     update bm_chat.uploads set cleaning=true where mid=m;
     if not exists(select from storage.objects where bucket_id='chat-private' and name='v1/'||token::text)
       then return '"absent"'; end if;
     -- Only compensate an object tagged by this exact upload attempt.
     if exists(select from storage.objects where bucket_id='chat-private' and name='v1/'||token::text
          and user_metadata->>'attempt'=token::text)
       then return '"cleanup"'; end if;
     return '"unknown"';
   end if;
   if not pending.cleaning or exists(select from storage.objects where bucket_id='chat-private' and name='v1/'||token::text)
     then raise exception 'unavailable'; end if;
   delete from bm_chat.uploads where mid=m;
   return 'true';
 end if;
 if not bm_chat.allowed(actor_id,c) then raise exception 'unavailable'; end if;
 if not exists(select from storage.buckets where id='chat-private' and public=false and file_size_limit=2097152)
   then raise exception 'unavailable'; end if;
 if op='read' then
  return (select jsonb_build_object('type',f.mime,'key','v1/'||f.ticket::text,'sha',f.checksum,'size',f.bytes)
   from bm_chat.media f join public.messages x on x.id=f.mid
   where x.conversation_id=c and f.thread=c and f.mid=m and not exists(select from bm_chat.changes where mid=m and removed is not null)
   and not exists(select from bm_chat.hidden where viewer=actor_id and mid=m)
   and not exists(select from bm_chat.history where viewer=actor_id and thread=c and cleared>=x.created_at));
 end if;
 if op='check' then return 'true'; end if;
 if op='reserve' then
   perform pg_advisory_xact_lock(hashtextextended(m::text,433));
   select * into done from bm_chat.media where mid=m;
   if found then
     if done.actor=actor_id and done.thread=c and done.source_hash=digest and done.mime=kind then
       return '{"committed":true}';
     end if;
     raise exception 'unavailable';
   end if;
   if exists(select from public.messages where id=m) or exists(select from bm_chat.uploads where mid=m)
      or exists(select from bm_chat.history where thread=c and blocked) then raise exception 'unavailable'; end if;
   if not bm_chat.admit(actor_id,byte_count) then return '{"limited":true}'; end if;
   insert into bm_chat.uploads(mid,actor,thread,mime,bytes,source_hash,checksum)
     values(m,actor_id,c,kind,byte_count,digest,sha) returning * into pending;
   return jsonb_build_object('ticket',pending.ticket);
 end if;
 if op is distinct from 'commit' then raise exception 'unavailable'; end if;
 select * into strict pending from bm_chat.uploads where mid=m and actor=actor_id and thread=c
   and ticket=token and not cleaning for update;
 if pending.uploaded < now()-interval '5 minutes' or not exists(
   select from storage.objects where bucket_id='chat-private' and name='v1/'||token::text
     and user_metadata->>'attempt'=token::text and metadata->>'size'=pending.bytes::text and metadata->>'mimetype'=pending.mime)
   then raise exception 'unavailable'; end if;
 insert into public.messages(id,conversation_id,sender_id,body)
   values(m,c,actor_id,case pending.mime when 'image/jpeg' then '[Photo]' when 'audio/mp4' then '[Voice]' else '[Video]' end);
 insert into bm_chat.media(mid,actor,thread,uploaded,mime,bytes,source_hash,checksum,ticket)
   values(m,actor_id,c,pending.uploaded,pending.mime,pending.bytes,pending.source_hash,pending.checksum,token);
 delete from bm_chat.uploads where mid=m;
 return 'true';
end $$;
revoke all on function public.chat_media_v1 from public,anon,authenticated,service_role;
grant execute on function public.chat_media_v1 to service_role;
revoke all on all functions in schema bm_chat from public,anon,authenticated,service_role;
commit;
