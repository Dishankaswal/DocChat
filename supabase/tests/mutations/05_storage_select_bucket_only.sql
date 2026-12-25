-- Mutation 5: storage.objects select checks only the bucket, not
-- the owner folder, so any signed-in user lists every original.
-- rls_isolation.sql must fail its storage read check.
drop policy "Users read own document originals" on storage.objects;
create policy "Users read own document originals" on storage.objects
  for select to authenticated using (bucket_id = 'documents');
