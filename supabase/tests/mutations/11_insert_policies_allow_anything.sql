-- Mutation 11 (original 24 December breakage 2): chat_files and
-- document_chunks insert policies replaced with with check (true),
-- so a user can link any file into any chat and attach chunks to
-- any user's file under any user_id. This is stronger than
-- mutations 03 and 04, which weaken one check at a time.
-- rls_isolation.sql must fail its chat_files insert check.
drop policy "Users can insert their chat files" on public.chat_files;
create policy "Users can insert their chat files" on public.chat_files
  for insert with check (true);
drop policy "Users can insert their own document chunks"
  on public.document_chunks;
create policy "Users can insert their own document chunks"
  on public.document_chunks for insert with check (true);
