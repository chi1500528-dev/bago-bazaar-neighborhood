-- Read-only regression checks: no uploads, records, or permissions are changed.
-- These verify policy structure/path rules, not a signed-in Storage round trip.
WITH policy AS (
  SELECT roles, cmd, with_check AS rule
  FROM pg_policies
  WHERE schemaname = 'storage' AND tablename = 'objects'
    AND policyname = 'admin home banner uploads'
), checks AS (
  SELECT 'authenticated insert only' AS name,
    roles = ARRAY['authenticated']::name[] AND cmd = 'INSERT' AS passed FROM policy
  UNION ALL SELECT 'admin role required', rule LIKE '%has_role(%' AND rule LIKE '%admin%' FROM policy
  UNION ALL SELECT 'own banner folder required', rule LIKE '%foldername(name))[2]%' AND rule LIKE '%auth.uid()%' FROM policy
  UNION ALL SELECT 'private media bucket required', rule LIKE '%bucket_id = ''media''%' FROM policy
  UNION ALL SELECT 'metadata-independent upload', rule NOT LIKE '%metadata%' FROM policy
  UNION ALL SELECT 'private 5 MiB bucket unchanged', NOT public AND file_size_limit = 5242880
    FROM storage.buckets WHERE id = 'media'
), paths(name, path, expected) AS (
  VALUES
    ('WebP path accepted', 'home-banners/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.webp', true),
    ('PNG path accepted', 'home-banners/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.png', true),
    ('JPEG path accepted', 'home-banners/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.jpeg', true),
    ('SVG path rejected', 'home-banners/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.svg', false),
    ('wrong prefix rejected', 'other/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.webp', false)
)
SELECT name, passed FROM checks
UNION ALL
SELECT name, (path ~ '^home-banners/[0-9a-f-]{36}/[0-9a-f-]{36}[.](webp|png|jpeg)$') = expected FROM paths;