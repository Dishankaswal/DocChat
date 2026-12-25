-- Mutation 2: chats update policy weakened to true, so any
-- signed-in user can update (and try to reassign) any chat.
-- Note: weakening only WITH CHECK would not enable reassignment
-- on its own, because Postgres also checks the new row against
-- the SELECT policy; the suite's reassignment checks guard the
-- combined behaviour either way.
-- rls_isolation.sql must fail its chat update checks.
drop policy "Users can update their own chats" on public.chats;
create policy "Users can update their own chats" on public.chats
  for update using (true) with check (true);
