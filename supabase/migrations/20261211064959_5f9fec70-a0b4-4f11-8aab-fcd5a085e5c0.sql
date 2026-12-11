CREATE TABLE public.conversation_states (
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  pinned_at timestamptz,
  archived_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, user_id)
);
CREATE INDEX conversation_states_user_idx ON public.conversation_states (user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.conversation_states TO authenticated;
GRANT ALL ON public.conversation_states TO service_role;
ALTER TABLE public.conversation_states ENABLE ROW LEVEL SECURITY;
CREATE POLICY "conv state own" ON public.conversation_states FOR ALL TO authenticated
  USING (user_id = auth.uid() AND public.can_access_conversation(conversation_id))
  WITH CHECK (user_id = auth.uid() AND public.can_access_conversation(conversation_id));

CREATE TABLE public.shop_quick_replies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 300),
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX shop_quick_replies_shop_idx ON public.shop_quick_replies (shop_id, position, created_at);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shop_quick_replies TO authenticated;
GRANT ALL ON public.shop_quick_replies TO service_role;
ALTER TABLE public.shop_quick_replies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "quick replies owner" ON public.shop_quick_replies FOR ALL TO authenticated
  USING (public.is_shop_owner(shop_id))
  WITH CHECK (public.is_shop_owner(shop_id));