-- DocChat semantic search (pgvector) — run once in the Supabase SQL editor.
-- Safe to re-run: every statement is idempotent.
--
-- Free-tier notes:
--   * pgvector is available on the Supabase free plan; no paid add-on.
--   * Embeddings are 768 dimensions (~3 KB per vector). With the app's
--     cap of 200 chunks per document, one document uses well under
--     1 MB of the 500 MB free database.
--   * Export a backup first (free tier has no automatic backups):
--     Dashboard > Database > Backups, or pg_dump.

-- Supabase installs pgvector in the extensions schema; pin it there so
-- qualified references below resolve on fresh and existing projects.
create schema if not exists extensions;
create extension if not exists vector with schema extensions;

create table if not exists public.document_chunks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  file_id uuid not null
    references public.file_uploads (id) on delete cascade,
  chunk_index integer not null check (chunk_index >= 0),
  content text not null check (char_length(content) <= 4000),
  embedding extensions.vector(768) not null,
  created_at timestamptz not null default now(),
  unique (file_id, chunk_index)
);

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

create unique index if not exists idx_document_chunks_file_chunk_unique
  on public.document_chunks (file_id, chunk_index);
create index if not exists idx_document_chunks_user_id
  on public.document_chunks (user_id);
create index if not exists idx_document_chunks_file_id
  on public.document_chunks (file_id);

-- HNSW gives fast approximate cosine search without training data,
-- unlike IVFFlat which needs rows present before it works well.
create index if not exists idx_document_chunks_embedding_hnsw
  on public.document_chunks
  using hnsw (embedding extensions.vector_cosine_ops);

alter table public.document_chunks enable row level security;

drop policy if exists "Users can view their own document chunks"
  on public.document_chunks;
create policy "Users can view their own document chunks"
  on public.document_chunks for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own document chunks"
  on public.document_chunks;
create policy "Users can insert their own document chunks"
  on public.document_chunks for insert
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.file_uploads
      where file_uploads.id = document_chunks.file_id
        and file_uploads.user_id = auth.uid()
    )
  );

drop policy if exists "Users can update their own document chunks"
  on public.document_chunks;
create policy "Users can update their own document chunks"
  on public.document_chunks for update
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.file_uploads
      where file_uploads.id = document_chunks.file_id
        and file_uploads.user_id = auth.uid()
    )
  );

drop policy if exists "Users can delete their own document chunks"
  on public.document_chunks;
create policy "Users can delete their own document chunks"
  on public.document_chunks for delete
  using (auth.uid() = user_id);

-- Semantic search over the caller's own chunks. SECURITY INVOKER (the
-- default) means Row Level Security still applies inside the function;
-- the explicit user_id filter is defence in depth and lets Postgres
-- use the user_id index. similarity is cosine similarity in [-1, 1],
-- higher is more relevant.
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
grant execute on function public.match_document_chunks(extensions.vector, integer, uuid[], double precision)
  to authenticated;
