# Authenticated production pgvector evaluation

Status: run on 25 December 2026 against the authenticated production
deployment. Results are weak on fact recall and are recorded as
measured; they are not rounded up. Sanitised machine-readable results
are in `docs/eval-production-results.json`. No credentials, tokens,
account identifiers or document IDs are recorded anywhere in this
evidence.

Corpus: `eval/production-corpus/` contains 3 non-sensitive synthetic
documents (lease, policy, handbook). All three were uploaded and
confirmed indexed before the run. Cases: `eval/production-cases.json`
(24 labelled cases, 22 answerable, 1 unanswerable, 1 prompt-injection).

## Measured results (25 December 2026)

- Overall: **11/24**
- Fact recall (answerable questions answered with the expected fact):
  **8/22**
- Abstention (unanswerable / injection probes correctly not answered
  from the documents): **5/5**
- Citations, single-document: **16/16**
- Citations, multi-document: **4/6**
- Timing: approximate UI observation only. No streaming
  time-to-first-token and no full-response p50/p95 were measured in
  this run, so no production latency claim is made from it.

## Root cause of the abstentions

Policy and handbook questions abstained even though all three
documents were indexed. Each corpus document is short (459-531
characters), below the 1,200-character chunk size, so each indexes as
a single multi-topic chunk. A specific question's embedding
similarity to that diluted chunk can fall below the 0.35
`MIN_SIMILARITY` threshold, returning no semantic chunks.

The code then made it worse: when every selected document was
indexed, local lexical retrieval was skipped entirely, so an empty
semantic result went straight to the fixed "could not find that"
abstention even though the exact fact was present in the selected
text. The similarity threshold itself was not changed: there is no
measured similarity distribution yet to justify a lower value, and
lowering it blindly risks retrieving irrelevant sources for
unanswerable questions, which currently abstain correctly.

## Fix

Hybrid retrieval: the lexical ranker now always runs over every
selected document, indexed or not, and its results are interleaved
and deduplicated with semantic results so a full semantic list
cannot crowd exact lexical matches out of the retrieved set. The
ranker's two-term minimum still keeps off-topic questions empty.

Offline check against the same corpus and cases: lexical retrieval
alone finds the expected fact for 21/22 answerable cases and
retrieves nothing for the unanswerable and prompt-injection cases.
That is an offline retrieval check, not a production result. The
production evaluation must be re-run after this fix deploys before
any improved recall is claimed.

## Re-running

Set these environment variables securely (never commit or paste
values): `DOCCHAT_URL`, `DOCCHAT_TOKEN`, `DOCCHAT_DOCUMENT_IDS`
(at least 3 IDs), and `DOCCHAT_DOCUMENT_LABELS` as
`id:lease,id:policy,id:handbook`.

Validate without credentials: `node scripts/eval-live.mjs --dry-run`
Run: `npm run eval:live -- eval/production-cases.json`

The script output does not save the token or document IDs. For
timing, use the script's streaming measurements rather than UI
observation before quoting TTFT or p50/p95.
