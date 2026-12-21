-- Phase C: original-file Storage, page citations, ingestion status.
-- Idempotent; safe to re-run. Free-tier safe: private bucket capped
-- at 4 MB/file (app cap), owner-folder RLS, no public access.
alter table public.file_uploads
  add column if not exists storage_path text,
  add column if not exists page_count integer,
  add column if not exists ingestion_status text not null default 'ready',
  add column if not exists ingestion_error text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname='file_uploads_ingestion_status_check') then
    alter table public.file_uploads add constraint file_uploads_ingestion_status_check
      check (ingestion_status in ('uploading','processing','ready','failed'));
  end if;
end $$;
create unique index if not exists idx_file_uploads_storage_path
  on public.file_uploads(storage_path) where storage_path is not null;
alter table public.document_chunks add column if not exists page_number integer;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('documents','documents',false,4194304,
  array['application/pdf','image/png','image/jpeg','image/webp','image/gif','text/plain','text/markdown','text/csv'])
on conflict (id) do update set public=false,
  file_size_limit=excluded.file_size_limit,
  allowed_mime_types=excluded.allowed_mime_types;

-- Objects live at <user_id>/<uuid>-<name>; only the owner folder is
-- readable/writable. No anon/public policies are created.
drop policy if exists "Users read own document originals" on storage.objects;
create policy "Users read own document originals" on storage.objects
  for select to authenticated
  using (bucket_id='documents' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "Users upload own document originals" on storage.objects;
create policy "Users upload own document originals" on storage.objects
  for insert to authenticated
  with check (bucket_id='documents' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "Users update own document originals" on storage.objects;
create policy "Users update own document originals" on storage.objects
  for update to authenticated
  using (bucket_id='documents' and (storage.foldername(name))[1]=auth.uid()::text)
  with check (bucket_id='documents' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "Users delete own document originals" on storage.objects;
create policy "Users delete own document originals" on storage.objects
  for delete to authenticated
  using (bucket_id='documents' and (storage.foldername(name))[1]=auth.uid()::text);

-- Page-aware semantic search (replaces Phase A signature return).
drop function if exists public.match_document_chunks(extensions.vector,integer,uuid[],double precision);
create function public.match_document_chunks(
  query_embedding extensions.vector(768),
  match_count integer default 8,
  filter_file_ids uuid[] default null,
  match_threshold double precision default 0.35)
returns table(id uuid,file_id uuid,file_name text,chunk_index integer,
  page_number integer,content text,similarity double precision)
language sql stable security invoker set search_path=public,extensions as $$
  select chunks.id,chunks.file_id,files.file_name,chunks.chunk_index,
    chunks.page_number,chunks.content,
    1-(chunks.embedding OPERATOR(extensions.<=>) query_embedding)
  from public.document_chunks chunks
  join public.file_uploads files on files.id=chunks.file_id
  where chunks.user_id=auth.uid() and files.user_id=auth.uid()
    and (filter_file_ids is null or chunks.file_id=any(filter_file_ids))
    and 1-(chunks.embedding OPERATOR(extensions.<=>) query_embedding)
        >= greatest(-1,least(match_threshold,1))
  order by chunks.embedding OPERATOR(extensions.<=>) query_embedding
  limit greatest(1,least(match_count,20));
$$;
revoke all on function public.match_document_chunks(extensions.vector,integer,uuid[],double precision) from public;
revoke execute on function public.match_document_chunks(extensions.vector,integer,uuid[],double precision) from anon;
grant execute on function public.match_document_chunks(extensions.vector,integer,uuid[],double precision) to authenticated;
