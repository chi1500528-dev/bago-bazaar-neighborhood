-- First return to the previous app with media admissions paused.
-- Keep all message, quote, pin, moderation and attachment records intact.
begin;
revoke all on function public.chat_context_v1 from public,anon,authenticated,service_role;
revoke all on function public.chat_transfer_v1 from public,anon,authenticated,service_role;
notify pgrst,'reload schema';
commit;
