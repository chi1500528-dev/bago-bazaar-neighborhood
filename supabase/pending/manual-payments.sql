-- Draft after product-choices. Private metadata and opaque evidence references, no public storage.
begin;
create schema bm_pay;
revoke all on schema bm_pay from public,anon,authenticated,service_role;
create table bm_pay.methods(shop uuid references public.shops, method text check(method in ('KBZPay','WavePay','AYA Pay','CB Pay','UAB Pay','MMQR (Myanmar QR)','KBZ mBanking','AYA Mobile Banking','CB Banking','Yoma Bank Next','UAB Mobile Banking','MAB Mobile Banking','A+ (A Bank)')),
 rev int not null, enabled boolean not null, details jsonb not null, primary key(shop,method));
create table bm_pay.reviewers(member uuid primary key references staff_access.members on delete cascade, account uuid not null, shop uuid not null, granted_by uuid not null);
create table bm_pay.payments(oid uuid primary key references public.orders, shop uuid not null, method text not null, amount int not null check(amount>0),
 snapshot jsonb not null, state text not null default 'awaiting', rev int not null default 0);
create table bm_pay.events(oid uuid references bm_pay.payments, rev int, actor uuid, action text, stamp timestamptz default now(), reference text, photo text, primary key(oid,rev));
create table bm_pay.saved(sig text primary key,original text,patched text);
revoke all on all tables in schema bm_pay from public,anon,authenticated,service_role;

-- No client access to object keys, capacity controls or reservations.
create table bm_pay.capacity(singleton boolean primary key check(singleton),writes boolean not null default false,
 reviewed timestamptz, paused boolean not null default true);
insert into bm_pay.capacity(singleton) values(true);
create table bm_pay.objects(id uuid primary key default gen_random_uuid(), shop uuid not null, principal uuid not null,
 target uuid, method text not null, revision int not null, fingerprint text not null, sha text,
 bytes int not null default 131072 check(bytes between 128 and 131072),
 state text not null default 'pending' check(state in ('pending','uploaded','linked','cleaning','deleted')),
 created timestamptz not null default now());
create table bm_pay.operations(stamp timestamptz default now(), principal uuid, shop uuid, kind text not null, bytes int not null);
create index on bm_pay.operations(stamp);
revoke all on all tables in schema bm_pay from public,anon,authenticated,service_role;

create function bm_pay.bind(pic text,who uuid,s uuid,o uuid,m text,r int) returns void language plpgsql set search_path='' as $$
begin
 if pic !~ '^[0-9a-f-]{36}$' then raise exception 'IMAGE'; end if;
 update bm_pay.objects set state='linked' where id=pic::uuid and principal=who and shop=s
 and target is not distinct from o and method=m and revision=r and state='uploaded' and created>now()-interval '1 day';
 if not found then raise exception 'IMAGE';end if;
end $$;

create function public.shop_pay_v1(op text,s uuid,a jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); m staff_access.members; d jsonb; code text:=a->>'method'; q text:=coalesce(a->>'qr',''); r int;
begin
 if op='list' and public.shop_is_public(s) then
  return (select coalesce(jsonb_agg(jsonb_build_object('method',method,'rev',rev)),'[]') from bm_pay.methods where shop=s and enabled);
 end if;
 if uid is null or not exists(select from public.shops where id=s and owner_id=uid for share) then raise exception 'FORBIDDEN';end if;
 if op='grants' then return (select coalesce(jsonb_agg(member),'[]') from bm_pay.reviewers where shop=s and granted_by=uid); end if;
 if op='settings' then
  return jsonb_build_object('methods',(select coalesce(jsonb_agg(details||jsonb_build_object('method',method,'rev',rev,'enabled',enabled)),'[]') from bm_pay.methods where shop=s),
   'reviewers',(select coalesce(jsonb_agg(member),'[]') from bm_pay.reviewers where shop=s and granted_by=uid));
 elsif op='reviewer' then
  select * into strict m from staff_access.members where id=(a->>'member')::uuid and shop_id=s and owner_id=uid for update;
  delete from bm_pay.reviewers where member=m.id;
  if (a->>'enabled')::boolean then
   if not m.active or not m.view_orders then raise exception 'FORBIDDEN';end if;
   insert into bm_pay.reviewers values(m.id,m.account_id,s,uid);
  end if;
 elsif op='save' then
  if coalesce(length(trim(a->>'holder')),0) not between 1 and 80 or coalesce(length(trim(a->>'account')),0) not between 1 and 64
     or length(a->>'note')>250 then raise exception 'INVALID';end if;

  perform pg_advisory_xact_lock(hashtextextended(s::text||code,712));
  select rev into r from bm_pay.methods where shop=s and method=code for update;
  if coalesce(r,0) is distinct from (a->>'rev')::int then raise exception 'STALE';end if;
  d:=jsonb_build_object('holder',trim(a->>'holder'),'account',trim(a->>'account'),'note',coalesce(a->>'note',''),'qr',q);
  if q<>'' and not exists(select from bm_pay.methods where shop=s and method=code and details->>'qr'=q) then
   perform bm_pay.bind(q,uid,s,null,code,coalesce(r,0));
  end if;
  insert into bm_pay.methods values(s,code,1,(a->>'enabled')::boolean,d)
   on conflict(shop,method) do update set details=d,rev=bm_pay.methods.rev+1,enabled=excluded.enabled;
 else raise exception 'INVALID';end if;
 return 'true';
end $$;

create function bm_pay.capture(oid uuid,s uuid,amount int,items jsonb) returns void language plpgsql set search_path='' as $$
declare a jsonb:=items->0->'payment'; m bm_pay.methods;
begin
 if a is null then return; end if;
 select * into m from bm_pay.methods where shop=s and method=a->>'method' and enabled and rev=(a->>'rev')::int for share;
 if not found or amount is distinct from (a->>'amount')::int then raise exception 'PRICE_CHANGED';end if;

 insert into bm_pay.payments values(oid,s,m.method,amount,m.details,'awaiting',0);
end $$;
do $$
declare sig text;src text;mark text:='insert into public.order_status_history(';
begin
 foreach sig in array array['public.place_order(uuid,jsonb,public.delivery_method,text,text,uuid,text,text,text)','public.place_guest_order(uuid,jsonb,public.delivery_method,text,text,text,text)'] loop
  src:=pg_get_functiondef(sig::regprocedure);
  if cardinality(string_to_array(src,mark))<>2 or strpos(src,'bm_choices.take_line')=0 then raise exception 'Checkout drift';end if;
  execute replace(src,mark,'perform bm_pay.capture(v_order,p_shop_id,v_subtotal,p_items); '||mark);
  insert into bm_pay.saved values(sig,src,pg_get_functiondef(sig::regprocedure));
 end loop;
end $$;

create function bm_pay.ungrant() returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from bm_pay.reviewers where member=old.id;
 return new;
end $$;
create trigger bm_pay_revoke after update on staff_access.members for each row
 when(not new.active or not new.view_orders or new.account_id<>old.account_id or new.shop_id<>old.shop_id or new.owner_id<>old.owner_id)
 execute function bm_pay.ungrant();

create function bm_pay.cancel() returns trigger language plpgsql security definer set search_path='' as $$
declare p bm_pay.payments;
begin
 update bm_pay.payments set rev=rev+1,state='refund_review'
 where oid=new.id returning * into p;
 if found then insert into bm_pay.events(oid,rev,actor,action) values(p.oid,p.rev,auth.uid(),p.state);end if;
 return new;
end $$;
create trigger bm_pay_cancel after update of status on public.orders for each row
 when(new.status='cancelled' and old.status is distinct from new.status) execute function bm_pay.cancel();

create function bm_pay.access_order(ident uuid,op text,a jsonb,guest boolean,uid uuid default auth.uid()) returns jsonb language plpgsql set search_path='' as $$
declare o public.orders; p bm_pay.payments; owner boolean; reviewer boolean; buyer boolean;
 pic text:=nullif(a->>'photo',''); ref text:=nullif(trim(a->>'reference'),''); next_state text; evidence bm_pay.events;
begin
 select * into strict o from public.orders where id=ident for update;
 buyer:=guest or coalesce(uid=o.customer_id,false);
 owner:=not guest and exists(select from public.shops where id=o.shop_id and owner_id=uid);
 reviewer:=not guest and not buyer and (owner or exists(
  select from bm_pay.reviewers r join staff_access.members m on m.id=r.member and m.shop_id=r.shop and m.account_id=r.account
  join public.shops s on s.id=m.shop_id and s.owner_id=m.owner_id and s.owner_id=r.granted_by
  join auth.users u on u.id=m.account_id
  where r.shop=o.shop_id and r.account=uid and m.active and m.view_orders and s.is_active and s.status='approved'
  and u.deleted_at is null and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<=now()) for share of r,m,s));
 if not (buyer or reviewer) then raise exception 'FORBIDDEN';end if;
 select * into p from bm_pay.payments where oid=ident for update;
 if not found then return null;end if;
 if p.shop<>o.shop_id or p.amount<>o.subtotal or p.amount<>o.total then raise exception 'MISMATCH';end if;
 if op is distinct from 'read' then
  if (a->>'rev')::int is distinct from p.rev or (a->>'amount')::int is distinct from p.amount then raise exception 'STALE';end if;
  if op='submit' and buyer and p.state in ('awaiting','rejected','resubmit') and o.status<>'cancelled' then
   if length(ref)>96 or (select count(*) from bm_pay.events where oid=ident and action='pending')>=5
     or exists(select from bm_pay.events where oid=ident and action='pending' and stamp>now()-interval '30 seconds') then raise exception 'LIMIT';end if;
   if pic is not null then perform bm_pay.bind(pic,case when guest then ident else uid end,p.shop,ident,p.method,p.rev);end if;
   next_state:='pending';
  elsif reviewer and op in ('paid','rejected','resubmit') and p.state='pending' and o.status<>'cancelled' then
   next_state:=op;
  elsif owner and reviewer and p.state='refund_review' and op in ('refunded','no_transfer') and o.status='cancelled'
   and (op='refunded' or not exists(select from bm_pay.events where oid=ident and action='paid')) then next_state:=op;
  else raise exception 'FORBIDDEN';end if;
  insert into bm_pay.events values(ident,p.rev+1,case when not guest then uid end,next_state,now(),
    case when op='submit' then ref end,case when op='submit' then pic end);
  update bm_pay.payments set rev=rev+1,state=next_state where oid=ident returning * into p;
 end if;
 select * into evidence from bm_pay.events where oid=ident and action='pending' order by rev desc limit 1;
 return p.snapshot||jsonb_build_object('state',p.state,'method',p.method,'rev',p.rev,'amount',p.amount,'review',reviewer,
  'owner',owner and reviewer,'reference',evidence.reference,'photo',evidence.photo,
  'wasPaid',exists(select from bm_pay.events where oid=ident and action='paid'));
end $$;
create function public.order_pay_v1(ident uuid,op text,a jsonb default '{}') returns jsonb language sql security definer set search_path='' as $$
 select bm_pay.access_order(ident,op,a,false)
$$;
create function public.guest_pay_v1(digest_hex text,op text,a jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare ident uuid;
begin
 select order_id into strict ident from guest_private.receipts where digest=digest_hex;
 return bm_pay.access_order(ident,op,a,true);
end $$;
-- Only the server can supply verified identity / private guest digest. Never accept an object path.
create function public.evidence_v1(who uuid,guest_hash text,op text,a jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c bm_pay.capacity; x bm_pay.objects; v jsonb; s uuid; ident uuid; actor uuid; m text; r int;
 obj uuid:=(a->>'id')::uuid; k text; n int; total bigint; calls int; hour_actor int; hour_shop int;
begin
 perform pg_advisory_xact_lock(717612349);
 select * into strict c from bm_pay.capacity for share;
 if op='deleted' then
  update bm_pay.objects set state='deleted' where id=obj and state='cleaning';
  if not found then raise exception 'STALE';end if;
  return 'true';
 end if;
 if c.paused or c.reviewed is null or c.reviewed not between now()-interval '7 days' and now() then raise exception 'PAUSED';end if;
 if op='reap' then
  select * into x from bm_pay.objects where state in ('pending','uploaded','cleaning') and created<=now()-interval '1 day'
    order by created limit 1 for update;
  if not found then return null;end if;
  update bm_pay.objects set state='cleaning' where id=x.id;
  k:='delete'; n:=0;
 else
  if guest_hash is not null then
   if who is not null then raise exception 'FORBIDDEN';end if;
   select order_id into strict ident from guest_private.receipts where digest=guest_hash;
   actor:=ident;
  else
   if not exists(select from auth.users where id=who and deleted_at is null and (banned_until is null or banned_until<=now())) then raise exception 'FORBIDDEN';end if;
   actor:=who; ident:=(a->>'ident')::uuid;
  end if;
  if ident is not null then
   v:=bm_pay.access_order(ident,'read','{}',guest_hash is not null,who);
   if v is null then raise exception 'FORBIDDEN';end if;
   select shop,method,rev into strict s,m,r from bm_pay.payments where oid=ident;
   if op<>'read' and ((v->>'review')::boolean or v->>'state' not in ('awaiting','rejected','resubmit')) then raise exception 'FORBIDDEN'; end if;
  else
   s:=(a->>'shop')::uuid; m:=a->>'method';
   if not exists(select from public.shops where id=s and owner_id=who for share) or length(m) not between 1 and 48 then raise exception 'FORBIDDEN';end if;
   select details,rev into v,r from bm_pay.methods where shop=s and method=m for share;
   r:=coalesce(r,0);
  end if;
  if op='read' then
   if obj is null or (obj::text is distinct from (v->>'qr') and obj::text is distinct from (v->>'photo')) then raise exception 'FORBIDDEN';end if;
   select * into strict x from bm_pay.objects where id=obj and shop=s and method=m and state='linked'
    and (target is null or target=ident);
   k:='get';n:=x.bytes;
  elsif op in ('reserve','finish') then
   if not c.writes or r is distinct from (a->>'rev')::int then raise exception 'PAUSED'; end if;
   if op='finish' then
    update bm_pay.objects set state='uploaded',bytes=(a->>'bytes')::int,sha=a->>'sha'
     where id=obj and principal=actor and shop=s and method=m and target is not distinct from ident and revision=r
      and state='pending' and created>now()-interval '5 minutes' and a->>'sha' ~ '^[a-f0-9]{64}$' returning * into strict x;
    return jsonb_build_object('id',x.id);
   end if;
   if coalesce(a->>'fingerprint','') !~ '^[a-f0-9]{64}$' then raise exception 'IMAGE';end if;
   select * into x from bm_pay.objects where principal=actor and shop=s and method=m and target is not distinct from ident and revision=r
    and fingerprint=a->>'fingerprint' and state='uploaded' and created>now()-interval '23 hours' limit 1;
   if found then return jsonb_build_object('id',x.id,'reuse',true);end if;
   n:=131072;k:='put';
   if n+(select coalesce(sum(bytes),0) from bm_pay.objects where state<>'deleted')>16777216 then raise exception 'MEDIA_FULL';end if;
   insert into bm_pay.objects(shop,principal,target,method,revision,fingerprint)
    values(s,actor,ident,m,r,a->>'fingerprint') returning * into x;
  else raise exception 'INVALID'; end if;
 end if;
 -- Prepay attempts including failures. Rolling window covers month boundaries.
 select coalesce(sum(bytes),0),count(*) filter(where kind=k),
  count(*) filter(where kind=k and principal=actor and stamp>now()-interval '1 hour'),
  count(*) filter(where kind=k and shop=s and stamp>now()-interval '1 hour')
 into total,calls,hour_actor,hour_shop from bm_pay.operations where stamp>now()-interval '32 days';
 if total+n>67108864 or (k='get' and (calls>=5000 or hour_actor>=60 or hour_shop>=240))
  or (k='put' and (calls>=1000 or hour_actor>=6 or hour_shop>=24)) or (k='delete' and calls>=1000) then raise exception 'MEDIA_FULL';end if;
 insert into bm_pay.operations(principal,shop,kind,bytes) values(actor,s,k,n);
 return jsonb_build_object('id',x.id,'bytes',x.bytes,'sha',x.sha);
end $$;
revoke all on function public.evidence_v1(uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.evidence_v1(uuid,text,text,jsonb) to service_role;
revoke all on all functions in schema bm_pay from public,anon,authenticated,service_role;
revoke all on function public.shop_pay_v1(text,uuid,jsonb),public.order_pay_v1(uuid,text,jsonb),public.guest_pay_v1(text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.shop_pay_v1(text,uuid,jsonb) to anon,authenticated;
grant execute on function public.order_pay_v1(uuid,text,jsonb) to authenticated;
grant execute on function public.guest_pay_v1(text,text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
