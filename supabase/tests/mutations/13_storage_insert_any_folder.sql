-- Mutation 13 (original 24 December breakage 4): storage.objects
-- insert policy checks only the bucket, not the owner folder, so
-- a signed-in user uploads originals into another user's folder.
-- rls_isolation.sql must fail its storage upload check.
drop policy "Users upload own document originals" on storage.objects;
create policy "Users upload own document originals" on storage.objects
  for insert to authenticated with check (bucket_id = 'documents');
