-- Mutation 17: avatars select checks only the bucket, not the
-- owner folder, so any signed-in user lists (and can sign URLs
-- for) every profile picture. rls_isolation.sql must fail its
-- avatars read check.
drop policy "Users read own profile picture" on storage.objects;
create policy "Users read own profile picture" on storage.objects
  for select to authenticated using (bucket_id = 'avatars');
