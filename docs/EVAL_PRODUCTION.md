# Authenticated production pgvector evaluation

Status: prepared, blocked on credentials. No production result is claimed
until the run below completes.

Corpus: `eval/production-corpus/` contains 3 non-sensitive documents
(lease, policy, handbook). Upload and index all three in a dedicated
account, then label 24 cases in `eval/production-cases.json`
(22 answerable, 1 unanswerable, 1 prompt-injection).

Set these environment variables securely (never commit or paste values):
`DOCCHAT_URL`, `DOCCHAT_TOKEN`, `DOCCHAT_DOCUMENT_IDS` (at least 3 IDs),
and `DOCCHAT_DOCUMENT_LABELS` as `id:lease,id:policy,id:handbook`.

Validate without credentials: `node scripts/eval-live.mjs --dry-run`
Run: `npm run eval:live -- eval/production-cases.json`

Output `docs/eval-production-results.json` records date, document count,
retrieval accuracy, citation validity, grounding, TTFT p50/p95 and
full-response p50/p95. It does not save the token or document IDs.
