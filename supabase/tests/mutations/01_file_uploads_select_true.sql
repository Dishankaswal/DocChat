-- Mutation 1: file_uploads select policy weakened to true, so any
-- signed-in user reads every user's files.
-- rls_isolation.sql must fail its file_uploads read check.
alter policy "Users can view their own files"
  on public.file_uploads using (true);
