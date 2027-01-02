-- Roll the app back first. Preserve every committed caption and media record.
begin;
drop function public.chat_caption_v1(uuid,uuid,uuid,text,uuid,uuid,text,boolean);
notify pgrst,'reload schema';
commit;
