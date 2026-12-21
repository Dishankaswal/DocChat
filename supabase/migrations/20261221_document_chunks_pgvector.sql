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

create extension if not exists vector;

create table if not exists public.document_chunks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  document_id uuid not null
    references public.file_uploads (id) on delete cascade,
  chunk_index integer not null check (chunk_index >= 0),
  content text not null check (char_length(content) <= 4000),
  embedding vector(768) not null,
  created_at timestamptz not null default now(),
  unique (document_id, chunk_index)
);

create index if not exists idx_document_chunks_user_id
  on public.document_chunks (user_id);
create index if not exists idx_document_chunks_document_id
  on public.document_chunks (document_id);

-- HNSW gives fast approximate cosine search without training data,
-- unlike IVFFlat which needs rows present before it works well.
create index if not exists idx_document_chunks_embedding_hnsw
  on public.document_chunks
  using hnsw (embedding vector_cosine_ops);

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
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own document chunks"
  on public.document_chunks;
create policy "Users can update their own document chunks"
  on public.document_chunks for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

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
create or replace function public.match_document_chunks(
  query_embedding vector(768),
  match_count integer default 8,
  filter_document_ids uuid[] default null
)
returns table (
  id uuid,
  document_id uuid,
  file_name text,
  chunk_index integer,
  content text,
  similarity double precision
)
language sql
stable
set search_path = public
as $$
  select
    chunks.id,
    chunks.document_id,
    files.file_name,
    chunks.chunk_index,
    chunks.content,
    1 - (chunks.embedding <=> query_embedding) as similarity
  from public.document_chunks as chunks
  join public.file_uploads as files on files.id = chunks.document_id
  where chunks.user_id = auth.uid()
    and (
      filter_document_ids is null
      or chunks.document_id = any (filter_document_ids)
    )
  order by chunks.embedding <=> query_embedding
  limit greatest(1, least(match_count, 20));
$$;

grant execute on function public.match_document_chunks(vector, integer, uuid[])
  to authenticated;
