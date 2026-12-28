-- Mutation 15: document_chunks insert policy alone replaced with
-- with check (true). Mutation 11 weakens chat_files and
-- document_chunks together and trips the chat_files assertion
-- first, so this isolates the document_chunks half of original
-- 24 December breakage 2: chunks can be inserted under another
-- user's id against any file.
-- rls_isolation.sql must fail its document_chunks insert check.
drop policy "Users can insert their own document chunks"
  on public.document_chunks;
create policy "Users can insert their own document chunks"
  on public.document_chunks for insert with check (true);
