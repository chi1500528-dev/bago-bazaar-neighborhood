-- Review draft. Apply only after owner approval. Adding a stored generated
-- column computes values for existing rows and can lock/rewrite the table.
-- Keep this expression aligned with effectivePrice() and order pricing.
alter table public.products
  add column effective_selling_price integer generated always as (
    case when sale_price < price then sale_price else price end
  ) stored;

-- After release approval and PostgREST schema refresh, catalogQuery can use
-- effective_selling_price in gte, lte and order before range. Keep the shop and
-- product visibility filters and the existing unique id ordering tie-breaker.
-- On Sale should explicitly compare the two prices across the entire result set.
