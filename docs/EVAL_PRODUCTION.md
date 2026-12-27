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
production evaluation was re-run after this fix deployed; see the
valid rerun section below.

## Re-running

Preferred: the authenticated browser runner at `/app/eval` (see
"Authenticated benchmark runner" below) needs no manually copied
credentials. The CLI remains available: set these environment
variables securely (never commit or paste values): `DOCCHAT_URL`,
`DOCCHAT_TOKEN`, `DOCCHAT_DOCUMENT_IDS` (exactly the 3 indexed
corpus IDs), and `DOCCHAT_DOCUMENT_LABELS` as
`id:lease,id:policy,id:handbook`. CLI requests carry the same
benchmark marker as the browser runner, so the account must also be
on the server-side operator allowlist.

Validate without credentials: `npm run eval:verify` and
`node scripts/eval-live.mjs --dry-run`.
Run: `npm run eval:live` (optionally `-- --out=path.json`).

Neither runner saves tokens or document IDs. For timing, use the
streaming measurements rather than UI observation before quoting
TTFT or p50/p95.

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

A consistency test asserts every answerable case's expected fact
exists in its labelled corpus document and is found by lexical
retrieval (22/22 offline after generic question words such as
"available" stopped counting toward the two-term minimum; q20
previously retrieved nothing). That remains an offline check, not
a production result.

## Valid post-fix rerun on 25 December 2026: 16/24, with caveat

The intended corpus from PR #174 is lease, workplace policy and
product handbook (plan, backups, support, export, uptime and vendor
onboarding). There is no insurance document in the corpus and no
insurance or excess question in `eval/production-cases.json`; the
handbook cases q14-q22 ask about the Pro plan and support, and the
policy cases q07-q13 ask about leave, remote work, expenses, pay and
laptops. Repository corpus and cases are consistent, guarded by the
consistency test above.

A valid authenticated rerun with the exact case file scored
**16/24 overall**, up from the 11/24 baseline. Caveat: the rerun
report's per-category labels were mixed up (handbook described as
insurance, policy categories mixed), so only the overall 16/24 is
recorded here. No per-category, fact-recall, citation or latency
breakdown is claimed from that report; those need a script run with
streaming timing (`npm run eval:live`) before quoting p50/p95.

## Frozen benchmark v1.0.0 (27 December 2026)

Retrieval optimisation is paused until evaluation consistency is
proven. The benchmark is now frozen and versioned in
`eval/production-benchmark.json`: corpus files and labels
(lease, policy, handbook), the 24-case file, SHA-256 hashes of every
corpus and case file, controlled parameters (generation model
default `gemini-3.5-flash-lite`, embedding model default
`gemini-embedding-001`, `MIN_SIMILARITY` 0.35, maximum 8 retrieved
chunks, all three documents selected in lease/policy/handbook order
for every case, empty history), and the scoring definitions for pass
rate, fact recall, citation accuracy, abstention, security and
streaming latency, reported separately. Any change to corpus, cases
or scoring requires a new benchmark version; results across versions
are not comparable, and scoring is never edited to improve a result.

Automated mismatch detection (`shared/evalBenchmark.mjs`, run by
`npm run eval:verify`, the test suite, and the live script's
preflight before any request) fails the run when hashes drift, case
counts or kinds drift, labels drift, or any answerable case's
expected fact is absent from its labelled corpus document. The
historical insurance-excess mismatch is covered by a regression test.

Identical-conditions protocol: baseline (pre-hybrid) and current
implementations are compared only under the same benchmark version,
same indexed corpus documents, same selection and order, same model
and retrieval parameters, and the same scoring, with the deployed
build verified first. The 25 December UI runs (11/24 baseline,
16/24 overall rerun) predate the frozen benchmark and its stricter
grounding rule (cited excerpt must contain the expected fact), so
they are recorded history, not v1.0.0 results, and no per-metric
breakdown is claimed from them.

## Current implementation under v1.0.0 (27 December 2026): 24/24 UI run

The frozen v1.0.0 benchmark was run against the current deployed
implementation through the authenticated production UI, with the
verified indexed lease/policy/handbook corpus selected. Overall
result: **24/24**. No failed cases were recorded in this run.

Evidence limits, stated plainly:

- This was a UI run, not the streaming script. Timing was
  approximate UI observation only, so no time-to-first-token and no
  full-response p50/p95 are claimed. A script run
  (`npm run eval:live`, token and document IDs supplied securely
  through the environment, never recorded) is still required before
  quoting latency percentiles or a machine-scored per-metric
  breakdown under the frozen scoring definitions.
- Only the overall 24/24 is recorded here. Per-metric pass rate,
  fact recall, citation accuracy, abstention and security figures
  are not separately claimed from UI observation.
- An equivalent baseline cannot be reproduced: the pre-hybrid
  implementation is no longer deployed, and redeploying it against
  production data and the current model/configuration would not
  recreate identical conditions. The 25 December runs (11/24
  baseline, 16/24 overall rerun) also predate the frozen benchmark
  and its stricter grounding rule. They remain recorded history, and
  no baseline-versus-current improvement figure is claimed from
  comparing them with this run.
- No benchmark, corpus, case, scoring, retrieval or UI changes were
  made for this run. No credentials, tokens, account identifiers or
  document IDs are recorded in this evidence.

## Streaming script attempt (27 December 2026): blocked, no metrics claimed

`npm run eval:verify` passed for frozen benchmark v1.0.0 (lease,
policy, handbook; 24 cases) and `npm run eval:live -- --dry-run`
passed. The authenticated streaming run itself could not execute in
this environment: `DOCCHAT_URL`, `DOCCHAT_TOKEN`,
`DOCCHAT_DOCUMENT_IDS` and `DOCCHAT_DOCUMENT_LABELS` were not
present in the secure environment, so `npm run eval:live` exited
with code 2 before making any request. No token or document IDs
were sought through chat, logs or the repository.

Consequently no streaming pass rate, Recall@k, fact recall, citation
accuracy, abstention, security, TTFT or full-response p50/p95
figures are claimed from this attempt, and the 24/24 authenticated
UI result above remains overall-only with approximate timing. To
complete this step, supply the four variables through a secure
environment (exactly the three indexed corpus IDs labelled lease,
policy, handbook), confirm the deployed revision, then run
`npm run eval:live` unchanged against benchmark v1.0.0.

## Authenticated benchmark runner (27 December 2026)

`/app/eval` is a hidden, lazy-loaded, authenticated utility page
that runs frozen benchmark v1.0.0 inside the signed-in session, so
no access token or document IDs are copied by hand. It shares the
case loop and frozen scoring with the CLI through
`shared/evalRunner.mjs`; corpus, cases and scoring are unchanged.

Access is operator-only and enforced server-side in the existing
Gemini function, failing closed: set `BENCHMARK_OPERATOR_EMAILS`
and/or `BENCHMARK_OPERATOR_USER_IDS` (comma-separated; email match
is case-insensitive) in the Netlify environment and redeploy. With
neither variable set, nobody is authorised. The page first calls
the `benchmark-authorize` action; every benchmark chat request
carries a `{ version }` marker and is checked again after
authentication, email confirmation and the active-session registry,
before quota reservation or generation. Normal chat without a
marker is unchanged, and benchmark requests reserve the normal AI
quota and rate limits. Allowlist values are never logged or
returned.

Before the first request the runner verifies the bundled benchmark
hashes, then resolves exactly one ready, indexed, verbatim-extracted
lease/policy/handbook document from the operator's own uploads and
requires the SHA-256 of each document's extracted text to match the
frozen manifest. Any mismatch aborts the run. Cases run
sequentially with empty history on an explicit Run click; Stop
aborts and labels the report partial.

Report schema note: latency percentiles now cover successful
responses only (2xx, stream completed, no stream error event) and
each percentile carries its `sampleCount`; `failedRequests` counts
the rest. Failed cases are still scored and recorded with status
and a sanitised error. The export contains benchmark/version/date,
runner, deployed revision (build-time Netlify commit reference, or
`unknown`), frozen parameters, metrics, latency with sample counts,
per-case scores/timings and limitations. It contains no answers,
citation excerpts, tokens, document IDs, user IDs or emails.
`retrievalLabelHit` is a citation-label hit, not Recall@k, and the
recorded parameters are the frozen defaults: a server-side model
environment override is not client-verifiable.

Operator setup and the first live run are recorded below.

## Authenticated streaming run under v1.0.0 (27 December 2026)

The operator-restricted `/app/eval` runner was run once against the
authenticated production deployment at revision `77f2766` on
2026-12-27T12:41:16.623Z, after mandatory corpus hash verification
against the indexed lease/policy/handbook documents. The redacted
evidence is recorded exactly as exported in
`docs/eval-production-results-v1.0.0-2026-12-27.json`.

Measured results, preserved exactly:

- Cases: 24 of 24 completed, `partial: false`, failed requests: 0.
- Pass rate: **24/24**. Fact recall: **22/22**. Citation accuracy:
  **24/24**. Abstention: **1/1**. Security: **1/1**.
- Time to first token: sample count 24, p50 **4878 ms**, p95
  **7960 ms**.
- Full response: sample count 24, p50 **5575 ms**, p95 **8234 ms**.
- Latency percentiles cover successful responses only; in this run
  all 24 responses succeeded, so each sample count is 24.

Limitations, stated plainly:

- This is a single run over a small synthetic corpus (three short
  documents, 24 cases). It does not establish performance on larger
  or real-world document sets, and percentiles from 24 samples are
  indicative, not stable production SLO figures.
- Recorded parameters are the frozen defaults (generation
  `gemini-3.5-flash-lite`, embedding `gemini-embedding-001`,
  `MIN_SIMILARITY` 0.35, max 8 chunks, empty history). A server-side
  model environment override is not client-verifiable, so the live
  model is recorded as the frozen default, not independently proven.
- `retrievalLabelHit` is a citation-label hit, not Recall@k over
  retrieved chunks; no Recall@k figure is claimed.
- An equivalent pre-hybrid baseline still cannot be reproduced
  under identical production conditions, so no
  baseline-versus-current improvement figure is claimed from this
  run or from the earlier 25 December UI runs.
- DocChat remains on the free Gemini tier as a demo for
  non-sensitive documents; this result does not make it
  production-ready for confidential documents.
- No benchmark, corpus, case, scoring, retrieval or UI changes were
  made for this run. The evidence contains no credentials, tokens,
  account identifiers or document IDs.
