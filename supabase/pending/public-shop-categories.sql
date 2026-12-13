-- REVIEW ONLY, NOT APPLIED. Public shop_categories reads currently fail for anon
-- with permission denied for function is_shop_owner. Existing public read policy
-- invokes this helper even for approved shops. Grant only helper execution, not
-- new table privileges or policies. is_shop_owner checks auth.uid(), so anonymous
-- callers cannot gain ownership. Verify helper definition and authenticated grants
-- again before rollout; test guest, owner, and another account separately.
grant execute on function public.is_shop_owner(uuid) to anon;
