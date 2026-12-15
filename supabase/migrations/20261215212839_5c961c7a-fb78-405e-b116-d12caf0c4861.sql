ALTER POLICY "admin home banner uploads" ON storage.objects WITH CHECK (
  bucket_id = 'media'
  AND public.has_role((SELECT auth.uid()), 'admin')
  AND (storage.foldername(name))[2] = (SELECT auth.uid())::text
  AND name ~ '^home-banners/[0-9a-f-]{36}/[0-9a-f-]{36}[.](webp|png|jpeg)$'
);