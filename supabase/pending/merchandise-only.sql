-- Pending review. Run as the function owner after comparing the deployed definition.
-- Same signature, caller checks, stock logic and grants. No historical updates.
do $patch$
declare
  fn regprocedure := 'public.place_order(uuid,jsonb,public.delivery_method,text,text,uuid,text,text,text)'::regprocedure;
  original text := pg_get_functiondef(fn);
  assignment text := 'if p_method = ''delivery'' then v_fee := v_shop.delivery_fee; end if;';
begin
  if (select count(*) from pg_proc where pronamespace='public'::regnamespace and proname='place_order') <> 1
     or cardinality(string_to_array(original, assignment)) <> 2
     or position('v_fee int := 0;' in original) = 0
     or position('total = v_subtotal + v_fee' in original) = 0
     or regexp_count(lower(original), 'v_fee') <> 4 then
    raise exception 'Unexpected checkout definition. Stop for compatibility review.';
  end if;
  execute replace(original, assignment, 'v_fee := 0; -- Courier paid separately');
end;
$patch$;
