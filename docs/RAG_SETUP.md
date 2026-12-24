# Enabling semantic search (pgvector)

DocChat works without this step: answers already retrieve and cite the
most relevant document sections using local ranking in the browser.
Running the migration below upgrades retrieval to semantic (meaning
based) search with Gemini embeddings stored in Supabase pgvector.

Everything here runs on free tiers. No paid add-on is required.

## 1. Back up first

The Supabase free tier has no automatic backups. Before changing the
schema, export the database (Dashboard → Database → Backups, or
`pg_dump`) so the change can be undone.

## 2. Run the migration

1. Open the Supabase dashboard for the DocChat project and sign in with
   the account that owns it.
2. Go to **SQL Editor → New query**.
3. Paste the contents of
   [`supabase/migrations/20261221000100_document_chunks_pgvector.sql`](../supabase/migrations/20261221000100_document_chunks_pgvector.sql)
   and run it.
4. Confirm it succeeded. The script is idempotent, so running it twice
   is safe.

This creates:

- the `vector` extension,
- a `document_chunks` table (768-dimension embeddings) with Row Level
  Security so users only ever see their own chunks,
- an HNSW cosine index for fast approximate search,
- a `match_document_chunks(query_embedding, match_count, filter_file_ids,
  match_threshold)` function that returns the most relevant sections
  for a question, restricted to the signed-in user. Chunks reference
  their file via `document_chunks.file_id`; `match_threshold`
  defaults to 0.35, so older three-argument calls keep working.

## 3. Index existing documents

New uploads are indexed automatically. For documents uploaded before
the migration, click the ⌕ button beside each document in the sidebar.
A ✓ means the document is indexed for semantic search. Indexing is
idempotent; clicking again simply refreshes the stored sections.

## 4. Verify

Ask a question whose wording differs from the document (for example,
ask about "monthly cost" when the document says "rent per week").
Semantic search should still find the right section, and the answer
should cite it like `[1]`, with the source expandable under the answer
including a relevance percentage.

## Free-tier sizing

- Embeddings are 768 dimensions, roughly 3 KB per stored vector.
- Documents are capped at 200 chunks, so one document uses well under
  1 MB of the 500 MB free database.
- Embedding requests use the Gemini free tier and are rate-limited
  server-side; if quota is exhausted, chat automatically falls back to
  local ranking instead of failing.
- Free Supabase projects pause after about a week of inactivity and
  may need a manual restore from the dashboard before a demo.

## Optional configuration

The embedding model defaults to `gemini-embedding-001`. To override it,
set `GEMINI_EMBEDDING_MODEL` in the Netlify environment variables
(server-side only, never with a `VITE_` prefix). If the replacement
model cannot output 768 dimensions, update `EMBEDDING_DIMENSIONS` in
`shared/rag.mjs` and the `vector(768)` column together, then re-index.

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Index button says semantic search is not enabled | Migration not run yet | Run step 2, then index again |
| Answers cite sources but show no relevance % | Local fallback is active | Check the migration ran and the document shows ✓ |
| Indexing fails for every document | Gemini quota or key issue | Check `GEMINI_API_KEY` in Netlify and free-tier quota |
| Demo loads but data is missing | Free project paused | Restore it from the Supabase dashboard |


## Phase A migration (chat integrity, quotas, threshold)

After the pgvector migration, run
`supabase/migrations/20261221000300_audit_phase_a.sql` in the SQL editor.
It is idempotent and adds: atomic chat saving with message sequence,
RLS ownership checks on both sides of chat_files/document_chunks,
`indexed_at` / `index_truncated` / `chunk_count` on documents, a
0.35 similarity threshold in `match_document_chunks`, and durable
daily AI quotas with usage accounting (`ai_usage`,
`reserve_ai_request`, `record_ai_usage`). The app degrades
gracefully before it runs, but the guarantees above need it.
