-- Mutation 16: row level security disabled on document_chunks
-- alone. Mutation 10 disables it on chat_messages and
-- document_chunks together and trips the chat_messages assertion
-- first, so this isolates the document_chunks half of original
-- 24 December breakage 1.
-- rls_isolation.sql must fail its document_chunks read check.
alter table public.document_chunks disable row level security;
