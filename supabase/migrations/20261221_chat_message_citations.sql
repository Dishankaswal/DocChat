-- Persist citation sources with saved assistant messages.
-- Idempotent; run once in the Supabase SQL editor. Free-tier safe:
-- the app caps this at 8 citations x 2000 chars per message.
alter table public.chat_messages
  add column if not exists citations jsonb not null default '[]'::jsonb;

alter table public.chat_messages
  drop constraint if exists chat_messages_citations_is_array;
alter table public.chat_messages
  add constraint chat_messages_citations_is_array
  check (jsonb_typeof(citations) = 'array' and jsonb_array_length(citations) <= 8);
