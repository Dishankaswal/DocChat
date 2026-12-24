-- How extracted_info was produced: 'verbatim' (text file or PDF text
-- layer, word for word) or 'ai' (model extraction for images and
-- scanned PDFs). Null for rows uploaded before this column existed.
alter table public.file_uploads
  add column if not exists extraction_method text
  check (extraction_method in ('verbatim', 'ai'));
