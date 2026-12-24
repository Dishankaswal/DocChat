-- Phase B: stored token estimate + citation cleanup on document delete.
-- Idempotent; safe to re-run. Export a backup first (free tier has
-- no automatic backups).

-- The file list shows token usage without downloading document text,
-- so the estimate is stored once at upload time.
alter table public.file_uploads
  add column if not exists token_estimate integer;

update public.file_uploads
set token_estimate = ceil(char_length(coalesce(extracted_info, '')) / 4.0)::integer
where token_estimate is null;

alter table public.file_uploads
  alter column token_estimate set default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'file_uploads_token_estimate_nonnegative'
  ) then
    alter table public.file_uploads
      add constraint file_uploads_token_estimate_nonnegative
      check (token_estimate >= 0);
  end if;
end $$;

-- Saved citations copy document excerpts into chat_messages. When a
-- document is deleted, blank those copies in the owner's chats so
-- deleted content does not linger in history. Security invoker:
-- RLS on chats/chat_messages still applies to the caller.
create or replace function public.blank_document_citations(p_file_id uuid)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  updated_count integer;
begin
  update public.chat_messages as messages
  set citations = (
    select coalesce(
      jsonb_agg(
        case
          when elem ->> 'documentId' = p_file_id::text
            then elem || jsonb_build_object(
              'content', '',
              'fileName', 'Deleted document'
            )
          else elem
        end
      ),
      '[]'::jsonb
    )
    from jsonb_array_elements(messages.citations) as elem
  )
  where messages.chat_id in (
      select id from public.chats where user_id = auth.uid()
    )
    and messages.citations @> jsonb_build_array(
      jsonb_build_object('documentId', p_file_id::text)
    );
  get diagnostics updated_count = row_count;
  return updated_count;
end;
$$;

-- Supabase default privileges grant EXECUTE on new public functions
-- to anon as well, and revoking from public does not remove that
-- explicit grant, so revoke from anon by name too.
revoke all on function public.blank_document_citations(uuid) from public;
revoke execute on function public.blank_document_citations(uuid) from anon;
revoke execute on function public.blank_document_citations(uuid) from public;
grant execute on function public.blank_document_citations(uuid)
  to authenticated;
