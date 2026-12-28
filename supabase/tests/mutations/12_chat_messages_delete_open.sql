-- Mutation 12 (original 24 December breakage 3): chat_messages
-- delete policy opened to everyone, so any signed-in user deletes
-- messages from other users' chats.
-- A targeted cross-user delete is still filtered by the select
-- policy, so the suite catches this in the anonymous matrix:
-- rls_isolation.sql must fail with 'anon deleted chat_messages'.
drop policy "Users can delete messages from their chats"
  on public.chat_messages;
create policy "Users can delete messages from their chats"
  on public.chat_messages for delete using (true);
