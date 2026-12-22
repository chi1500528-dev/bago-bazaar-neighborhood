-- REVIEW DRAFT — NOT APPLIED. Preview and the live site share one database.
-- Purpose: let "read / unread" on the customer Notifications page follow the account across
-- devices. Today the page keeps these marks per account in the browser only.
--
-- Scope: two small tables holding only the signed-in account's own marks. No change to orders,
-- order_status_history, promotions, chat, or any existing policy or function.

create table public.notification_read_state (
  user_id uuid primary key default auth.uid(),
  -- Everything at or before this moment is read ("Mark all as read").
  read_all_at timestamptz not null,
  updated_at timestamptz not null default now()
);

create table public.notification_reads (
  user_id uuid not null default auth.uid(),
  -- 'order' = order_status_history.id, 'promotion' = promotions.id
  kind text not null,
  ref_id uuid not null,
  read_at timestamptz not null default now(),
  primary key (user_id, kind, ref_id)
);

create or replace function public.notification_reads_validate()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.kind not in ('order', 'promotion') then
    raise exception 'unknown notification kind';
  end if;
  return new;
end; $$;
create trigger notification_reads_validate_trg
  before insert or update on public.notification_reads
  for each row execute function public.notification_reads_validate();

grant select, insert, update on public.notification_read_state to authenticated;
grant select, insert, delete on public.notification_reads to authenticated;
grant all on public.notification_read_state, public.notification_reads to service_role;

alter table public.notification_read_state enable row level security;
alter table public.notification_reads enable row level security;

create policy "Own read state read" on public.notification_read_state
  for select to authenticated using (user_id = auth.uid());
create policy "Own read state add" on public.notification_read_state
  for insert to authenticated with check (user_id = auth.uid());
create policy "Own read state edit" on public.notification_read_state
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "Own reads read" on public.notification_reads
  for select to authenticated using (user_id = auth.uid());
create policy "Own reads add" on public.notification_reads
  for insert to authenticated with check (user_id = auth.uid());
create policy "Own reads remove" on public.notification_reads
  for delete to authenticated using (user_id = auth.uid());

-- Validation before rollout (run on a copy or with two test accounts):
--  1. Account A marks an order notice read; account B still sees its own notices unread and
--     cannot select, insert, update or delete A's rows (expect 0 rows / permission error).
--  2. Signed-out (anon) requests to both tables return nothing and cannot write.
--  3. "Mark all as read" upserts one row for the account; a later status change shows unread.
--  4. kind other than 'order' / 'promotion' is rejected.
--  5. Account deletion: add both tables to the reviewed deletion draft so marks are removed.
-- Rollback: drop table public.notification_reads; drop table public.notification_read_state;
--           drop function public.notification_reads_validate();
-- After approval the page reads these tables first and keeps the browser marks as a fallback.
