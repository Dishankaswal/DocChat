-- Mutation 4: document_chunks insert checks only user_id, not file
-- ownership, so a user can attach chunks to another user's file.
-- rls_isolation.sql must fail its document_chunks insert check.
drop policy "Users can insert their own document chunks"
  on public.document_chunks;
create policy "Users can insert their own document chunks"
  on public.document_chunks for insert
  with check (auth.uid() = user_id);
