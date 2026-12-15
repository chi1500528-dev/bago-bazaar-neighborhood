-- Non-destructive client rollback after stage 1. Record active banner IDs first.
-- Pause banner edits. Run this BEFORE reverting the client, then check the old
-- promotions list. Leave the schema, RLS, follows, promotion rows and files intact.
-- To resume after redeployment, review and re-enable only the recorded IDs.
begin;
update public.promotions
set is_active = false
where is_home_banner and is_active
returning id;
commit;
