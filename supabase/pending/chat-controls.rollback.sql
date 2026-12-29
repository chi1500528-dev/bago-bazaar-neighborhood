-- Emergency containment after reverting the client. Preserve history, moderation
-- records, attachment bytes, blocks and the writer guards. No data recovery.
begin;
revoke execute on function public.chat_media_v1(uuid,uuid,uuid,text,text,int,text,text,uuid) from service_role;
revoke execute on function public.chat_action_v1(text,uuid,uuid,text,uuid[]) from authenticated;
commit;
