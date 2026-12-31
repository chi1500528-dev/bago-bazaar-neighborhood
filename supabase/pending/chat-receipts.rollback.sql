-- Revert the app first. Preserve receipt IDs and the existing chat RPCs.
begin;
revoke all on function public.chat_receipts_v1 from public, anon, authenticated, service_role;
notify pgrst,'reload schema';
commit;
