-- Review separately after chat-interactions. No credential, object, budget or mode changes.
begin;
alter table bm_chat.uploads add column provider text not null default 'supabase'
 check (provider in ('supabase','r2')), add column blocks text[], add column reply_to uuid;
alter table bm_chat.media add column provider text not null default 'supabase'
 check (provider in ('supabase','r2')), add column blocks text[];

-- Only the Supabase byte allocation is provider-specific. Both providers still
-- count toward database/file and sender limits, including pending reservations.
create or replace function bm_chat.admit(sender uuid, incoming int) returns boolean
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
   select actor, uploaded, bytes, provider from bm_chat.media
   union all select actor, uploaded, bytes, provider from bm_chat.uploads
 )
 select count(*),coalesce(sum(bytes) filter(where provider='supabase'),0),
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
     not exists(select from bm_chat.media f where f.provider='supabase' and o.name='v1/'||f.ticket::text)
     and not exists(select from bm_chat.uploads f where f.provider='supabase' and o.name='v1/'||f.ticket::text))
 )
 select coalesce(sum(size),0),coalesce(sum(size) filter(where bucket_id='chat-private'),0),
   count(*)<>count(size) into elsewhere,stray,unknown_size from objects;
 return not unknown_size and used+incoming+stray<=cap.budget
   and used+incoming+elsewhere+cap.other_project_bytes<=700000000;
end $$;

create table bm_chat.r2_control (
 singleton boolean primary key default true check(singleton),
 writes_enabled boolean not null default false,
 inventory_at timestamptz,
 scan_started timestamptz,
 scan_id uuid,
 scan_pages int not null default 0 check(scan_pages between 0 and 10),
 reads_enabled boolean not null default false,
 -- Estimated R2 relay usage including a conservative per-request allowance.
 relay_limit bigint not null default 0 check(relay_limit between 0 and 500000000),
 -- Include reserved space for any independently reconciled untracked objects.
 extra_bytes bigint not null default 0 check(extra_bytes between 0 and 5000000000)
);
insert into bm_chat.r2_control default values;
create table bm_chat.r2_usage (
 day date primary key, a bigint not null check(a>=0), b bigint not null check(b>=0),
 outbound bigint not null check(outbound>=0)
);
revoke all on bm_chat.r2_control,bm_chat.r2_usage from public,anon,authenticated,service_role;

-- Sliding 32 UTC dates cover any calendar month. Never refund a failed,
-- cancelled or ambiguous operation. Fail closed on missing control or clock reversal.
create function bm_chat.r2_meter(action text, payload int, extra bigint, probe boolean)
returns jsonb language plpgsql set search_path='' as $$
declare
 cfg bm_chat.r2_control; d date; ca bigint; cb bigint; traffic bigint; stored bigint;
 da int; db int; warnings text[] := '{}';
begin
 if current_setting('transaction_isolation') <> 'read committed' or
    payload is null or payload not between 0 and 2097152 or extra is null or extra<0
    or probe is null or action is null or action not in ('upload','get','head','list')
 then raise exception 'unavailable'; end if;
 perform pg_advisory_xact_lock(482516,1);
 select * into cfg from bm_chat.r2_control where singleton for update;
 if not found or not cfg.reads_enabled or (action='upload' and not cfg.writes_enabled)
 then return '{"reason":"paused"}'; end if;
 -- Storage freshness is provider specific. Only a reconciled S3 listing can
 -- refresh this time. SQL still counts reservations created during/after a scan.
 if action='upload' and (cfg.inventory_at is null or
    cfg.inventory_at not between clock_timestamp()-interval '24 hours' and clock_timestamp())
 then return '{"reason":"inventory"}'; end if;
 d:=(clock_timestamp() at time zone 'UTC')::date;
 if exists(select from bm_chat.r2_usage where day>d) then raise exception 'unavailable'; end if;
 -- Each immutable PUT attempt prepays its independent verification GET.
 da:=(action in ('upload','list'))::int;
 db:=(action in ('upload','get','head'))::int;
 -- Budget 8 KiB per storage operation for request/response overhead, even for tiny seeks.
 payload:=payload+8192*(da+db);
 select coalesce(sum(a),0)+da,coalesce(sum(b),0)+db,coalesce(sum(outbound),0)+payload
 into ca,cb,traffic from bm_chat.r2_usage where day>=d-31;
 select coalesce(sum(bytes),0)+cfg.extra_bytes+extra into stored from (
  select bytes from bm_chat.uploads where provider='r2'
  union all select bytes from bm_chat.media where provider='r2'
 ) f;
 if ca>100000 or cb>1000000 or traffic>cfg.relay_limit or
    (action='upload' and stored>5000000000) then
    return jsonb_build_object('reason','capacity','warnings',array_remove(array[
      case when ca>100000 then 'class-a' end,case when cb>1000000 then 'class-b' end,
      case when traffic>cfg.relay_limit then 'relay' end,case when stored>5000000000 then 'storage' end
    ],null));
 end if;
 if stored>=4000000000 then warnings:=array_append(warnings,'storage'); end if;
 if ca>=80000 then warnings:=array_append(warnings,'class-a'); end if;
 if cb>=800000 then warnings:=array_append(warnings,'class-b'); end if;
 if traffic*5>=cfg.relay_limit*4 then warnings:=array_append(warnings,'relay'); end if;
 if not probe then
  insert into bm_chat.r2_usage as r values(d,da,db,payload)
   on conflict(day) do update set a=r.a+da,b=r.b+db,outbound=r.outbound+payload;
 end if;
 return jsonb_build_object('available',true,'warnings',warnings);
end $$;
revoke all on function bm_chat.r2_meter from public,anon,authenticated,service_role;

-- Service only. The server derives actor_id via auth.getUser, never the body.
create function public.chat_r2_v1(actor_id uuid,c uuid,m uuid,op text,
 token uuid default null,target uuid default null,byte_count int default 1,
 kind text default null,digest text default null,sha text default null,parts text[] default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 p bm_chat.uploads; f bm_chat.media; info jsonb; charge jsonb; cfg bm_chat.r2_control;
 files int; daily bigint; items int; retry boolean;
begin
 if op in ('read','fetch') then
  -- Existing authorization includes personal hiding, unsend and cleared history.
  info:=public.chat_media_v1(actor_id,c,m,'read');
  if info is null then raise exception 'unavailable'; end if;
  select * into strict f from bm_chat.media where mid=m and thread=c;
  if op='read' then
   return info||jsonb_build_object('provider',f.provider,'blocks',f.blocks);
  end if;
  if f.provider<>'r2' or token is distinct from f.ticket or byte_count is null
    or byte_count not between 1 and f.bytes then raise exception 'unavailable'; end if;
  return bm_chat.r2_meter('get',byte_count,0,false);
 end if;
 if op is null or op not in ('check','reserve','commit','inventory','listed') or byte_count is null
    or byte_count not between 1 and 2097152 then raise exception 'unavailable'; end if;
 perform pg_advisory_xact_lock(hashtextextended(m::text,433));
 perform pg_advisory_xact_lock(482516,1);
 perform public.chat_media_v1(actor_id,c,m,'check');
 -- Short lease prevents concurrent callers exhausting LIST operations.
 -- The service supplies the complete verified inventory, never a client total.
 if op in ('inventory','listed') then
  select * into cfg from bm_chat.r2_control where singleton for update;
  if not found or not cfg.reads_enabled or not cfg.writes_enabled
    or not exists(select from bm_chat.capacity where singleton and budget>0)
    or exists(select from bm_chat.history where thread=c and blocked)
  then return '{"reason":"paused"}'; end if;
  if op='inventory' and token is null then
   if cfg.inventory_at between clock_timestamp()-interval '24 hours' and clock_timestamp()
    then return '{"fresh":true}'; end if;
   if cfg.scan_started>clock_timestamp()-interval '60 seconds' then return '{"reason":"busy"}'; end if;
   cfg.scan_id:=gen_random_uuid();
   cfg.scan_pages:=0;
   cfg.scan_started:=clock_timestamp();
  elsif token is null or cfg.scan_id is distinct from token or
    cfg.scan_started not between clock_timestamp()-interval '60 seconds' and clock_timestamp()
   then raise exception 'unavailable'; end if;
  if op='inventory' then
   if cfg.scan_pages>=10 then return '{"reason":"capacity"}'; end if;
   charge:=bm_chat.r2_meter('list',0,0,false);
   if charge ? 'reason' then return charge; end if;
   update bm_chat.r2_control set scan_id=cfg.scan_id,scan_started=cfg.scan_started,
    scan_pages=cfg.scan_pages+1 where singleton;
   return charge||jsonb_build_object('scan',cfg.scan_id);
  end if;
  -- A reservation can legitimately have no object yet. Every object must
  -- have an exact immutable ticket/size pair. No unknown key can be ignored.
  if parts is null or cardinality(parts)>8192 or cardinality(parts)<>(select count(distinct k) from unnest(parts) k)
   or exists(
    select unnest(parts) except
    (select ticket::text||':'||bytes::text from bm_chat.media where provider='r2'
     union all select ticket::text||':'||bytes::text from bm_chat.uploads where provider='r2'))
   or exists(
    select ticket::text||':'||bytes::text from bm_chat.media where provider='r2'
    except select unnest(parts))
   then return '{"reason":"paused"}'; end if;
  update bm_chat.r2_control set inventory_at=scan_started,scan_id=null,scan_started=null,scan_pages=0
   where singleton;
  return '{"fresh":true}';
 end if;
 select * into f from bm_chat.media where mid=m;
 if found then
  if f.actor<>actor_id or f.thread<>c or
     (op='reserve' and (f.source_hash is distinct from digest or f.mime is distinct from kind))
    then raise exception 'unavailable'; end if;
  if op='commit' then
   if f.ticket is distinct from token or f.provider<>'r2' then raise exception 'unavailable'; end if;
   return 'true';
  end if;
  return '{"committed":true}';
 end if;
 if exists(select from public.messages where id=m)
  or exists(select from bm_chat.history where thread=c and blocked)
  or (target is not null and bm_chat.excerpt(actor_id,c,target) is null)
 then raise exception 'unavailable'; end if;
 select * into p from bm_chat.uploads where mid=m for update;
 retry:=found;
 if retry and (p.provider<>'r2' or p.actor<>actor_id or p.thread<>c or p.cleaning
   or p.reply_to is distinct from target) then raise exception 'unavailable'; end if;
 -- A pause affects new attempts. Finish binding a verified, prepaid object.
 if op='commit' then
  if not retry or token is distinct from p.ticket or p.uploaded<now()-interval '5 minutes'
  then raise exception 'unavailable'; end if;
  insert into public.messages(id,conversation_id,sender_id,body)
    values(m,c,actor_id,case p.mime when 'image/jpeg' then '[Photo]' when 'audio/mp4' then '[Voice]' else '[Video]' end);
  insert into bm_chat.media(mid,actor,thread,uploaded,mime,bytes,source_hash,checksum,ticket,provider,blocks)
    values(m,actor_id,c,p.uploaded,p.mime,p.bytes,p.source_hash,p.checksum,token,'r2',p.blocks);
  delete from bm_chat.uploads where mid=m;
  if target is not null then insert into bm_chat.replies values(m,target); end if;
  return 'true';
 end if;
 -- Keep the global emergency switch. Supabase storage age belongs to bm_chat.admit only.
 if not exists(select from bm_chat.capacity where singleton and budget>0 for share)
 then return '{"reason":"paused"}'; end if;
 if retry then
  if op='reserve' and (p.source_hash is distinct from digest or p.mime is distinct from kind
    or p.bytes<>byte_count or p.checksum is distinct from sha or p.blocks is distinct from parts)
  then raise exception 'unavailable'; end if;
  byte_count:=p.bytes;
 end if;
 with ledger as (
  select actor,uploaded,bytes from bm_chat.media
  union all select actor,uploaded,bytes from bm_chat.uploads where mid<>m
 )
 select count(*),count(*) filter(where actor=actor_id and uploaded>now()-interval '1 day'),
   coalesce(sum(bytes) filter(where actor=actor_id and uploaded>now()-interval '1 day'),0)
 into items,files,daily from ledger;
 if files>=30 or daily+byte_count>12582912 then return '{"reason":"daily"}'; end if;
 if items>=8192 or pg_database_size(current_database())>=300000000 then return '{"reason":"capacity"}'; end if;
 charge:=bm_chat.r2_meter('upload',byte_count,case when retry then 0 else byte_count end,op='check');
 if op='check' or charge ? 'reason' then return charge; end if;
 if cardinality(parts) is distinct from (byte_count+65535)/65536 or array_ndims(parts)<>1 or
   exists(select from unnest(parts) x where x is null or x !~ '^[0-9a-f]{64}$')
 then raise exception 'unavailable'; end if;
 if retry then
  update bm_chat.uploads set uploaded=clock_timestamp() where mid=m;
 else
  insert into bm_chat.uploads(mid,actor,thread,mime,bytes,source_hash,checksum,provider,blocks,reply_to)
   values(m,actor_id,c,kind,byte_count,digest,sha,'r2',parts,target) returning * into p;
 end if;
 return charge||jsonb_build_object('ticket',p.ticket);
end $$;
revoke all on function public.chat_r2_v1 from public,anon,authenticated,service_role;
grant execute on function public.chat_r2_v1 to service_role;
notify pgrst,'reload schema';
commit;
