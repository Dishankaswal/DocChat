-- Mutation 3: chat_files insert checks only chat ownership, not
-- file ownership, so a user can link another user's file into
-- their own chat.
-- rls_isolation.sql must fail its chat_files insert check.
drop policy "Users can insert their chat files" on public.chat_files;
create policy "Users can insert their chat files" on public.chat_files
  for insert with check (exists (
    select 1 from public.chats
    where chats.id = chat_files.chat_id and chats.user_id = auth.uid()
  ));
