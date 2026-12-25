-- Mutation 6: session_registry granted to authenticated with a
-- permissive select policy, exposing every user's sessions.
-- rls_isolation.sql must fail its session_registry read check.
grant select on public.session_registry to authenticated;
create policy "Mutation readable registry" on public.session_registry
  for select to authenticated using (true);
