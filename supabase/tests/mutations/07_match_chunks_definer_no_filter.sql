-- Mutation 7: match_document_chunks recreated as security definer
-- with the ownership filters removed, so semantic search returns
-- every user's chunks and bypasses RLS.
-- rls_isolation.sql must fail its match_document_chunks checks.
create or replace function public.match_document_chunks(
  query_embedding extensions.vector(768),
  match_count integer default 8,
  filter_file_ids uuid[] default null,
  match_threshold double precision default 0.35)
returns table(id uuid, file_id uuid, file_name text,
  chunk_index integer, page_number integer, content text,
  similarity double precision)
language sql stable security definer
set search_path = public, extensions as $$
  select chunks.id, chunks.file_id, files.file_name,
    chunks.chunk_index, chunks.page_number, chunks.content,
    1 - (chunks.embedding OPERATOR(extensions.<=>) query_embedding)
  from public.document_chunks chunks
  join public.file_uploads files on files.id = chunks.file_id
  where (filter_file_ids is null
         or chunks.file_id = any(filter_file_ids))
    and 1 - (chunks.embedding OPERATOR(extensions.<=>) query_embedding)
        >= greatest(-1, least(match_threshold, 1))
  order by chunks.embedding OPERATOR(extensions.<=>) query_embedding
  limit greatest(1, least(match_count, 20));
$$;
