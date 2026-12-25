# Local semantic eval simulation (25 December 2026)

**Not production evidence.** No authenticated user token/document IDs
were available and no local Postgres/pgvector was present, so this is
a deterministic local embedding simulation (hashing bag-of-words,
256 dims, cosine, threshold 0.25), not Gemini and not the production
pgvector path. Authenticated numbers still require
`scripts/eval-live.mjs` with a real token against indexed documents.

- Corpus: 4 documents, 21 chunks, 41 labelled cases (including unanswerable and prompt-injection cases)
- Recall@3 / Recall@5: 0.733 / 0.733
- Citation validity (top citation carries labelled span): 0.667
- Grounding (labelled span in cited top-3): 0.733
- Unanswerable correctly empty: 9/11
- Simulated TTFT p50/p95: 0.154 ms / 0.847 ms
- Simulated full p50/p95: 0.154 ms / 0.850 ms

Reproduce: `npm run eval:semantic-local`. Full per-case rows are in
`docs/eval-semantic-local-results.json`. No IVFFlat or production
latency claim is made anywhere in README/docs; the index is HNSW.
