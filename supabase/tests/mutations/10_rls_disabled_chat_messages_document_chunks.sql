-- Mutation 10 (original 24 December breakage 1): row level
-- security disabled outright on chat_messages and document_chunks,
-- so table privileges alone decide access and any signed-in user
-- reads every user's messages and chunks.
-- rls_isolation.sql must fail its chat_messages read check.
alter table public.chat_messages disable row level security;
alter table public.document_chunks disable row level security;
