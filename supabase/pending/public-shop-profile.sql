-- Draft only. Existing shops keep NULLs. Reuse shops owner/admin writes and public read RLS.
-- No change to checkout pickup_info, delivery_note or fulfillment rules.
alter table public.shops
  add column public_delivery_note text,
  add column public_pickup_note text,
  add column maps_embed_url text check (
    maps_embed_url ~ '^https://www[.]google[.]com/maps/embed[?]pb=![a-zA-Z0-9!%+.,_~:=-]+$'
  ),
  add column maps_open_url text check (
    maps_open_url is null or (maps_embed_url is not null and (
      maps_open_url ~ '^https://maps[.]app[.]goo[.]gl/[a-zA-Z0-9_-]+([?][a-zA-Z0-9_=&-]+)?$'
      or maps_open_url ~ '^https://(www[.])?google[.]com/maps/(place/|search/|@|[?]q=)[^[:space:]<>"''\\]+$'
    ))
  );
-- For application rollback leave the nullable columns in place to retain merchant entries.
