-- Mutation 8: restrictive active-session policy dropped from
-- chats, so a revoked or unregistered session keeps reading and
-- writing chats with its still-valid JWT.
-- rls_isolation.sql must fail its unregistered-session checks.
drop policy "Active session required" on public.chats;
