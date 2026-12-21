-- DocChat audit Phase A: chat integrity, RLS ownership, retrieval
-- metadata, durable AI quotas and usage accounting.
-- Idempotent: safe to re-run in the Supabase SQL editor.
-- Free-tier safe: small metadata columns, one usage row per AI request.
-- Export a backup first (the free tier has no automatic backups).

-- Supabase installs pgvector in the extensions schema; pin it there so
-- qualified references below resolve on fresh and existing projects.
create schema if not exists extensions;
create extension if not exists vector with schema extensions;

-- ------------------------------------------------------------------
-- Columns
-- ------------------------------------------------------------------
alter table public.file_uploads
  add column if not exists indexed_at timestamptz,
  add column if not exists index_truncated boolean not null default false,
  add column if not exists chunk_count integer not null default 0;

alter table public.chat_messages
  add column if not exists sequence integer,
  add column if not exists citations jsonb not null default '[]'::jsonb;

-- Backfill a stable per-chat order for existing rows. Duplicate rows
-- from the old save path are preserved (deleting them automatically
-- could remove legitimate repeated messages); new saves replace the
-- whole chat atomically via replace_chat_messages below.
with ordered as (
  select id,
         row_number() over (
           partition by chat_id order by created_at, id
         ) - 1 as seq
  from public.chat_messages
  where sequence is null
)
update public.chat_messages m
set sequence = ordered.seq
from ordered
where m.id = ordered.id;

alter table public.chat_messages
  alter column sequence set not null,
  alter column sequence set default 0;

create unique index if not exists idx_chat_messages_chat_sequence
  on public.chat_messages (chat_id, sequence);
create index if not exists idx_file_uploads_user_indexed
  on public.file_uploads (user_id, indexed_at);

-- Align installs created from an earlier draft of this migration,
-- which named the file reference document_id. The live schema (and
-- the app) uses file_id, matching chat_files.file_id.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'document_chunks'
      and column_name = 'document_id'
  ) and not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'document_chunks'
      and column_name = 'file_id'
  ) then
    alter table public.document_chunks rename column document_id to file_id;
  end if;
end $$;

-- Upsert target for re-indexing: one row per (file, chunk).
create unique index if not exists idx_document_chunks_file_chunk_unique
  on public.document_chunks (file_id, chunk_index);
create index if not exists idx_document_chunks_file_id
  on public.document_chunks (file_id);

-- ------------------------------------------------------------------
-- Row Level Security: every operation, with ownership of BOTH sides
-- of every relationship checked on insert/update.
-- ------------------------------------------------------------------
alter table public.file_uploads enable row level security;
alter table public.chats enable row level security;
alter table public.chat_messages enable row level security;
alter table public.chat_files enable row level security;
alter table public.document_chunks enable row level security;

drop policy if exists "Users can view their own files" on public.file_uploads;
create policy "Users can view their own files" on public.file_uploads
  for select using (auth.uid() = user_id);
drop policy if exists "Users can insert their own files" on public.file_uploads;
create policy "Users can insert their own files" on public.file_uploads
  for insert with check (auth.uid() = user_id);
drop policy if exists "Users can update their own files" on public.file_uploads;
create policy "Users can update their own files" on public.file_uploads
  for update using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
drop policy if exists "Users can delete their own files" on public.file_uploads;
create policy "Users can delete their own files" on public.file_uploads
  for delete using (auth.uid() = user_id);

drop policy if exists "Users can view their own chats" on public.chats;
create policy "Users can view their own chats" on public.chats
  for select using (auth.uid() = user_id);
drop policy if exists "Users can insert their own chats" on public.chats;
create policy "Users can insert their own chats" on public.chats
  for insert with check (auth.uid() = user_id);
drop policy if exists "Users can update their own chats" on public.chats;
create policy "Users can update their own chats" on public.chats
  for update using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
drop policy if exists "Users can delete their own chats" on public.chats;
create policy "Users can delete their own chats" on public.chats
  for delete using (auth.uid() = user_id);

drop policy if exists "Users can view messages from their chats" on public.chat_messages;
create policy "Users can view messages from their chats" on public.chat_messages
  for select using (exists (
    select 1 from public.chats
    where chats.id = chat_messages.chat_id and chats.user_id = auth.uid()
  ));
drop policy if exists "Users can insert messages to their chats" on public.chat_messages;
create policy "Users can insert messages to their chats" on public.chat_messages
  for insert with check (exists (
    select 1 from public.chats
    where chats.id = chat_messages.chat_id and chats.user_id = auth.uid()
  ));
drop policy if exists "Users can update messages in their chats" on public.chat_messages;
create policy "Users can update messages in their chats" on public.chat_messages
  for update using (exists (
    select 1 from public.chats
    where chats.id = chat_messages.chat_id and chats.user_id = auth.uid()
  )) with check (exists (
    select 1 from public.chats
    where chats.id = chat_messages.chat_id and chats.user_id = auth.uid()
  ));
drop policy if exists "Users can delete messages from their chats" on public.chat_messages;
create policy "Users can delete messages from their chats" on public.chat_messages
  for delete using (exists (
    select 1 from public.chats
    where chats.id = chat_messages.chat_id and chats.user_id = auth.uid()
  ));

drop policy if exists "Users can view their chat files" on public.chat_files;
create policy "Users can view their chat files" on public.chat_files
  for select using (exists (
    select 1 from public.chats
    where chats.id = chat_files.chat_id and chats.user_id = auth.uid()
  ));
drop policy if exists "Users can insert their chat files" on public.chat_files;
create policy "Users can insert their chat files" on public.chat_files
  for insert with check (
    exists (
      select 1 from public.chats
      where chats.id = chat_files.chat_id and chats.user_id = auth.uid()
    )
    and exists (
      select 1 from public.file_uploads
      where file_uploads.id = chat_files.file_id
        and file_uploads.user_id = auth.uid()
    )
  );
drop policy if exists "Users can delete their chat files" on public.chat_files;
create policy "Users can delete their chat files" on public.chat_files
  for delete using (exists (
    select 1 from public.chats
    where chats.id = chat_files.chat_id and chats.user_id = auth.uid()
  ));

drop policy if exists "Users can view their own document chunks" on public.document_chunks;
create policy "Users can view their own document chunks" on public.document_chunks
  for select using (auth.uid() = user_id);
drop policy if exists "Users can insert their own document chunks" on public.document_chunks;
create policy "Users can insert their own document chunks" on public.document_chunks
  for insert with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.file_uploads
      where file_uploads.id = document_chunks.file_id
        and file_uploads.user_id = auth.uid()
    )
  );
drop policy if exists "Users can update their own document chunks" on public.document_chunks;
create policy "Users can update their own document chunks" on public.document_chunks
  for update using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.file_uploads
      where file_uploads.id = document_chunks.file_id
        and file_uploads.user_id = auth.uid()
    )
  );
drop policy if exists "Users can delete their own document chunks" on public.document_chunks;
create policy "Users can delete their own document chunks" on public.document_chunks
  for delete using (auth.uid() = user_id);

-- ------------------------------------------------------------------
-- Atomic chat save: replace all messages in one transaction, with an
-- explicit sequence. Saving the same chat any number of times leaves
-- exactly N rows; a failed insert rolls the delete back.
-- SECURITY INVOKER: RLS still applies.
-- ------------------------------------------------------------------
create or replace function public.replace_chat_messages(
  p_chat_id uuid,
  p_messages jsonb
)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  inserted_count integer;
begin
  if jsonb_typeof(p_messages) <> 'array'
     or jsonb_array_length(p_messages) > 500 then
    raise exception 'invalid messages' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.chats
    where id = p_chat_id and user_id = auth.uid()
  ) then
    raise exception 'chat not found' using errcode = '42501';
  end if;

  delete from public.chat_messages where chat_id = p_chat_id;

  insert into public.chat_messages (chat_id, role, content, citations, sequence)
  select
    p_chat_id,
    item->>'role',
    left(item->>'content', 100000),
    case
      when jsonb_typeof(item->'citations') = 'array'
        then item->'citations'
      else '[]'::jsonb
    end,
    (ordinality - 1)::integer
  from jsonb_array_elements(p_messages) with ordinality as t(item, ordinality)
  where item->>'role' in ('user', 'assistant')
    and coalesce(item->>'content', '') <> '';

  get diagnostics inserted_count = row_count;
  update public.chats set updated_at = now() where id = p_chat_id;
  return inserted_count;
end;
$$;
-- Supabase default privileges grant EXECUTE on new public functions
-- to anon as well, and revoking from public does not remove that
-- explicit grant, so revoke from anon by name too. Only signed-in
-- users may call this RPC.
revoke all on function public.replace_chat_messages(uuid, jsonb) from public;
revoke execute on function public.replace_chat_messages(uuid, jsonb) from anon;
revoke execute on function public.replace_chat_messages(uuid, jsonb) from public;
grant execute on function public.replace_chat_messages(uuid, jsonb)
  to authenticated;

-- ------------------------------------------------------------------
-- Similarity-thresholded semantic search. Irrelevant chunks are
-- dropped in Postgres instead of being presented as sources.
-- ------------------------------------------------------------------
drop function if exists public.match_document_chunks(extensions.vector, integer, uuid[]);
drop function if exists
  public.match_document_chunks(extensions.vector, integer, uuid[], double precision);
create function public.match_document_chunks(
  query_embedding extensions.vector(768),
  match_count integer default 8,
  filter_file_ids uuid[] default null,
  match_threshold double precision default 0.35
)
returns table (
  id uuid,
  file_id uuid,
  file_name text,
  chunk_index integer,
  content text,
  similarity double precision
)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  select
    chunks.id,
    chunks.file_id,
    files.file_name,
    chunks.chunk_index,
    chunks.content,
    1 - (chunks.embedding OPERATOR(extensions.<=>) query_embedding) as similarity
  from public.document_chunks as chunks
  join public.file_uploads as files on files.id = chunks.file_id
  where chunks.user_id = auth.uid()
    and files.user_id = auth.uid()
    and (
      filter_file_ids is null
      or chunks.file_id = any (filter_file_ids)
    )
    and 1 - (chunks.embedding OPERATOR(extensions.<=>) query_embedding)
        >= greatest(-1, least(match_threshold, 1))
  order by chunks.embedding OPERATOR(extensions.<=>) query_embedding
  limit greatest(1, least(match_count, 20));
$$;
-- Supabase default privileges grant EXECUTE on new public functions
-- to anon as well, and revoking from public does not remove that
-- explicit grant, so revoke from anon by name too. Only signed-in
-- users may call this RPC.
revoke all on function public.match_document_chunks(extensions.vector, integer, uuid[], double precision) from public;
revoke execute on function public.match_document_chunks(extensions.vector, integer, uuid[], double precision) from anon;
revoke execute on function public.match_document_chunks(extensions.vector, integer, uuid[], double precision) from public;
grant execute on function
  public.match_document_chunks(extensions.vector, integer, uuid[], double precision)
  to authenticated;

-- ------------------------------------------------------------------
-- Durable per-user AI quota + usage accounting. Rows are created and
-- completed only through the RPCs below (no direct insert/update), so
-- a client cannot reset its own quota. The advisory transaction lock
-- serialises reservations per user, so parallel requests across
-- serverless instances cannot overshoot the daily limit.
-- ------------------------------------------------------------------
create table if not exists public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique,
  user_id uuid not null references auth.users (id) on delete cascade,
  action text not null check (char_length(action) <= 40),
  estimated_tokens integer not null default 0 check (estimated_tokens >= 0),
  input_tokens integer check (input_tokens is null or input_tokens >= 0),
  output_tokens integer check (output_tokens is null or output_tokens >= 0),
  status text not null default 'reserved'
    check (status in ('reserved', 'completed', 'failed', 'aborted')),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists idx_ai_usage_user_created
  on public.ai_usage (user_id, created_at desc);

alter table public.ai_usage enable row level security;
drop policy if exists "Users can view their own AI usage" on public.ai_usage;
create policy "Users can view their own AI usage" on public.ai_usage
  for select using (auth.uid() = user_id);
revoke insert, update, delete on public.ai_usage from authenticated, anon;
grant select on public.ai_usage to authenticated;

create or replace function public.reserve_ai_request(
  p_request_id uuid,
  p_action text,
  p_estimated_tokens integer,
  p_daily_request_limit integer,
  p_daily_token_limit integer
)
returns table (allowed boolean, retry_after_seconds integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  requests_today integer;
  tokens_today bigint;
  next_midnight timestamptz;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai_usage:' || uid::text));

  select count(*),
         coalesce(sum(greatest(
           estimated_tokens,
           coalesce(input_tokens, 0) + coalesce(output_tokens, 0)
         )), 0)
    into requests_today, tokens_today
  from public.ai_usage
  where user_id = uid
    and created_at >= date_trunc('day', now() at time zone 'utc')
                      at time zone 'utc';

  if requests_today >= greatest(1, p_daily_request_limit)
     or tokens_today + greatest(0, p_estimated_tokens)
        > greatest(1, p_daily_token_limit) then
    next_midnight :=
      (date_trunc('day', now() at time zone 'utc') + interval '1 day')
      at time zone 'utc';
    return query select false,
      greatest(1, ceil(extract(epoch from next_midnight - now()))::integer);
    return;
  end if;

  insert into public.ai_usage (request_id, user_id, action, estimated_tokens)
  values (p_request_id, uid, left(p_action, 40),
          greatest(0, p_estimated_tokens))
  on conflict (request_id) do nothing;

  return query select true, 0;
end;
$$;
-- Supabase default privileges grant EXECUTE on new public functions
-- to anon as well, and revoking from public does not remove that
-- explicit grant, so revoke from anon by name too. Only signed-in
-- users may call this RPC.
revoke all on function public.reserve_ai_request(uuid, text, integer, integer, integer) from public;
revoke execute on function public.reserve_ai_request(uuid, text, integer, integer, integer) from anon;
revoke execute on function public.reserve_ai_request(uuid, text, integer, integer, integer) from public;
grant execute on function
  public.reserve_ai_request(uuid, text, integer, integer, integer)
  to authenticated;

create or replace function public.record_ai_usage(
  p_request_id uuid,
  p_input_tokens integer,
  p_output_tokens integer,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.ai_usage
  set input_tokens = greatest(0, coalesce(p_input_tokens, 0)),
      output_tokens = greatest(0, coalesce(p_output_tokens, 0)),
      status = case
        when p_status in ('completed', 'failed', 'aborted') then p_status
        else 'completed'
      end,
      completed_at = now()
  where request_id = p_request_id
    and user_id = auth.uid()
    and status = 'reserved';
end;
$$;
-- Supabase default privileges grant EXECUTE on new public functions
-- to anon as well, and revoking from public does not remove that
-- explicit grant, so revoke from anon by name too. Only signed-in
-- users may call this RPC.
revoke all on function public.record_ai_usage(uuid, integer, integer, text) from public;
revoke execute on function public.record_ai_usage(uuid, integer, integer, text) from anon;
revoke execute on function public.record_ai_usage(uuid, integer, integer, text) from public;
grant execute on function
  public.record_ai_usage(uuid, integer, integer, text)
  to authenticated;
