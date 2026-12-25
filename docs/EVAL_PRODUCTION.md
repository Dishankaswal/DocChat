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

## Reported rerun on 25 December 2026: invalid, not comparable

A rerun after the hybrid-retrieval merge was reported as unchanged
at 11/24, but its questions do not match
`eval/production-cases.json`: it described q07 as an insurance
excess question, while q07 in the case file is "How many annual
leave days are provided?" expecting "20 days" from the policy
document. No case file in this repository contains an excess or
insurance question, and the corpus contains no insurance document.
That rerun is therefore a cases/corpus mismatch, not an identical
post-fix rerun, and neither improvement nor regression is claimed
from it. Both result sets are recorded here and in
`docs/eval-production-results.json`: baseline 11/24 (valid), rerun
11/24 as reported (invalid).

Deployment of the hybrid-retrieval merge also could not be
confirmed from GitHub: the merge commit has all required CI checks
green but no Netlify deployment record or status. Before the next
rerun, confirm the deployed production build contains the fix,
then ask the exact `eval/production-cases.json` questions with
only lease, policy and handbook selected. A consistency test now
asserts every answerable case's expected fact exists in its
labelled corpus document and is found by lexical retrieval
(22/22 offline after generic question words such as "available"
stopped counting toward the two-term minimum; q20 previously
retrieved nothing). That remains an offline check, not a
production result.
