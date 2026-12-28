# Review status (updated 28 December 2026)

This maps the external review of commit `fa6452f` (12 tasks, 15 issues)
to current evidence. It does not claim production readiness for
confidential documents: the operator decision on 24 December 2026 is to
stay on the Gemini free tier and label the deployment a demo for
non-sensitive documents.

## Evidence available to a reviewer

- PRs: #151 trust boundaries, #152 upload/chat-save, #153 verbatim
  extraction, #154 workspace finishing, #155 real-Postgres CI,
  retention, export and live-eval script; #161/#162 two-session
  limit and settings; #170 CI pinning, scheduled usage cleanup,
  fallback removal, document-selection validation, parse5 override;
  #171 local semantic eval simulation.
- CI on `main`: required checks `lint-test-build` and `database-rls`;
  branch protection requires pull requests, up-to-date branches and
  both checks, and blocks force pushes and branch deletion. Admin
  bypass remains enabled for the solo maintainer.
- Live Supabase migrations applied and verified 24 December 2026:
  `20261224000100_extraction_method.sql` and
  `20261224000200_usage_retention.sql` (anon execute false,
  authenticated execute true, 90-day purge present).
- Dashboard checks 24 December 2026: Cloudflare Turnstile CAPTCHA
  enabled; email password minimum length 8. Leaked-password
  protection is a paid-plan feature and remains off on the free plan.
- Local eval: Recall@3 100% (27/27), unanswerable 10/10; this tests
  local keyword ranking only. `docs/live-eval-results.json` records a
  4-case public guided-demo run (all expected answers and citations,
  p50 839 ms, p95 4088 ms). `docs/EVAL_SEMANTIC_LOCAL.md` records a
  41-case local embedding simulation (4 documents, Recall@3 0.733,
  citation validity 0.667, grounding 0.733, unanswerable 9/11),
  explicitly not production pgvector or Gemini. The authenticated
  production eval was run on 25 December 2026 (3 indexed
  non-sensitive corpus documents, 24 labelled cases): overall
  11/24, fact recall 8/22, abstention 5/5, single-document
  citations 16/16, multi-document citations 4/6. Timing was
  approximate UI observation only, so no TTFT or p50/p95 claim is
  made. See `docs/EVAL_PRODUCTION.md` and
  `docs/eval-production-results.json` (no credentials or document
  IDs recorded).

## 12 tasks

| # | Task | Status | Evidence / remaining gap |
| --- | --- | --- | --- |
| 1 | Revoke leaked key, secret scan | Mostly done | Key revoked 21 Dec 2026 (signing-key rotation, HS256 revoked); both historical JWTs verified rejected with HTTP 401 by the live project on 28 Dec 2026 (see Authentication acceptance below), recorded in SECURITY.md; full-history gitleaks in CI with allowlist only for the two revoked-key commits. The revoked key remains in git history; history was not rewritten. |
| 2 | Chat saving and RLS | Done | Real Postgres 16 + pgvector CI applies migrations twice and runs two-user/anon isolation; chat-save rollback, selection sync, no re-save on load, queued saves (#152, #155). Original six deliberate breakages reproduced 28 Dec 2026, each failing with its expected named assertion (see RLS mutation acceptance below, #234). |
| 3 | Server prompts, durable quotas | Done | Server-built prompts, forged assistant history dropped, quota fails closed with 503, no in-memory fallback (#151). |
| 4 | Retrieval correctness | Partial | Production eval measured weak fact recall (8/22): short multi-topic documents index as one chunk and can fall below the 0.35 similarity threshold, and an empty semantic result previously suppressed lexical retrieval for indexed documents. Hybrid semantic+lexical retrieval now always runs; a reported post-fix rerun was invalid (its q07 described an insurance excess question that exists in no case file; q07 is annual leave), so a valid post-fix rerun with the exact case file scored 16/24 overall (baseline 11/24), recorded with a caveat in docs/EVAL_PRODUCTION.md: the rerun report mixed up per-category labels, so no breakdown or latency claim is made. |
| 5 | Document ingestion | Done | Private originals, status, aligned limits, storage errors surfaced, orphan cleanup, verbatim text/PDF text layer, AI-extracted labelling (#152, #153). Server-side validation: the chat function reads `ingestion_status` and rejects failed/processing documents with 409, so the guard is not client-only. |
| 6 | Grounding and evals | Partial | Local lexical + semantic-simulation evals, demo live results, and the authenticated production eval above (11/24 overall, fact recall 8/22, abstention 5/5, citations 16/16 single-document and 4/6 multi-document; timing UI-approximate only). The reported unchanged 11/24 rerun used mismatched questions and is recorded as invalid; a later valid rerun scored 16/24 overall with the label caveat above. A 27 December 2026 CLI attempt was blocked before any request (secure env vars absent); the operator-restricted authenticated runner then completed frozen v1.0.0 streaming evaluation the same day: 24/24 pass, fact recall 22/22, citation accuracy 24/24, abstention 1/1, security 1/1, 0 failed requests, TTFT n=24 p50 4878 ms p95 7960 ms, full response n=24 p50 5575 ms p95 8234 ms (single run, small synthetic corpus; see update below). |
| 7 | Prompt injection, markdown, CSP | Done | Markdown/link neutralisation; viewer uses in-panel PDF.js instead of framing Supabase, live-verified; CSP tests in suite. |
| 8 | Error handling, observability | Mostly done | Retry, request IDs, stop/retry UI; deletion and upload paths now check errors (#151, #152). |
| 9 | CI hardening | Done | Audit gate, coverage, eval, full-history secret scan, real-Postgres job, branch protection with required checks (#155). |
| 10 | Privacy and retention | Partial by decision | Privacy notice, citation blanking, checked account deletion, JSON export, and scheduled all-user 90-day usage purge (`purge_ai_usage_90d`, daily pg_cron job applied and verified live 25 December 2026, so retention applies to inactive users too, not only on their next request). Free-tier Gemini remains, so non-sensitive demo only. |
| 11 | Frontend restructuring | Done | Hook/data/panel split; dead retrieve action/client removed (#151); pre-migration fallbacks removed in #170, missing migrations fail explicitly. |
| 12 | Auth hardening | Mostly done | Reset/resend/Turnstile/recovery built; Turnstile and password minimum verified in dashboard. Leaked-password protection unavailable on free plan. |

## 15 issues

1. Leaked key in history: revoked and documented; still present in
   history by design, no rewrite. Full-history scan allowlists only
   those commits.
2. CSP viewer: fixed with PDF.js rendering, no Supabase iframe.
3. Real-database tests: `database-rls` CI job on Postgres 16 +
   pgvector, migrations applied twice, two-user/anon checks, and
   16 deliberate-weakening mutation checks that must each fail
   with a named expected assertion (28 Dec 2026, #234; see below).
4. Account deletion: every storage/row error checked, storage paged
   past 1,000 objects, user kept on failure, tests added.
5. Gemini tier: free tier kept by operator decision; demo and
   non-sensitive labelling in README, SECURITY.md and privacy copy.
6. Extraction honesty: text files verbatim, text PDFs via PDF.js text
   layer with page markers, scanned/image extraction labelled
   AI-extracted, summaries kept out of citable chunks.
7. Evals: local eval unchanged in scope and labelled as such; live
   script, public-demo results and the authenticated production
   eval (11/24, fact recall 8/22) recorded in
   `docs/EVAL_PRODUCTION.md`. Weak recall root-caused to
   single-chunk dilution plus suppressed lexical fallback; hybrid
   retrieval fix landed; frozen benchmark v1.0.0 authenticated streaming run completed 27 December 2026 (24/24, see update below) with its stated limitations.
8. Upload/selection edges: fixed and tested (#152).
9. Forged history: client assistant turns dropped (#151).
10. Chat-save gaps: rollback, selection sync, no load re-save, queued
    pending save (#152).
11. Migrations: unique timestamps, applied live for the two newest;
    fallbacks removed in #170; missing migrations fail explicitly.
12. Quota fail-open: fails closed in production (#151). No paid
    budget cap exists because the free tier was chosen.
13. Dead code: retrieve action/client removed (#151).
14. Retention/export: 90-day usage purge, stated retention, Settings
    JSON export (#155).
15. Dev vulnerabilities: Dependabot open alerts 0 on 25 Dec 2026;
    full npm audit (including dev, high+) is now a CI gate (#170),
    which caught and fixed parse5 via an 8.1.1 override. Semver dev transitive updated to 6.3.2 via override for GHSA-rfgr-cjwv-66j6; CI audit verifies. Actions/images are pinned to SHAs/digests (#170).
    The secret-scanning alert for the revoked historical key was
    resolved as revoked on 27 Dec 2026; open alerts verified 0 on
    28 Dec 2026 (see closure audit below).

## Honest summary for re-review

Strong prototype / MVP for non-sensitive documents. Not
production-ready for confidential documents while on the Gemini free
tier. The frozen benchmark v1.0.0 authenticated streaming run
(24/24) supersedes the earlier weak-recall measurement for the
current implementation, with the limitations recorded below
(single run, small synthetic corpus, no reproducible baseline, no
Recall@k claim). Remaining deferrals are listed in the closure
section: paid-plan auth features, the revoked key's presence in
history, major dependency upgrades, and external error monitoring
beyond the free GitHub Actions uptime workflow.

## Update 27 December 2026

Frontend migrated to strict TypeScript (PRs #191-#215, allowJs false,
build typechecks). Frozen benchmark v1.0.0 current run: 24/24 via
authenticated production UI, approximate timing only, baseline not
reproducible under identical conditions (docs/EVAL_PRODUCTION.md).
Security audit remediation: Dependabot and code-scanning alerts 0,
revoked-key secret-scanning alert resolved as revoked, GitGuardian
44253977 verified false positive, marked ignored in the dashboard, stale
Dependabot branches removed, major upgrades deferred. See SECURITY.md.

Authenticated benchmark runner added 27 December 2026: hidden
`/app/eval` page plus shared CLI/browser runner, server-enforced
operator allowlist failing closed (`BENCHMARK_OPERATOR_EMAILS`
and/or `BENCHMARK_OPERATOR_USER_IDS` in Netlify, values never
recorded), mandatory corpus hash verification, successful-response
latency percentiles with sample counts, redacted export only.

First authenticated streaming run recorded 27 December 2026
(deployed revision `77f2766`, evidence
`docs/eval-production-results-v1.0.0-2026-12-27.json`): 24/24
cases completed, 0 failed requests, pass rate 24/24, fact recall
22/22, citation accuracy 24/24, abstention 1/1, security 1/1.
TTFT sample count 24, p50 4878 ms, p95 7960 ms; full response
sample count 24, p50 5575 ms, p95 8234 ms. Limitations: single
run, small synthetic corpus, percentiles from 24 samples are
indicative only, recorded model parameters are frozen defaults
(server-side override not client-verifiable), `retrievalLabelHit`
is not Recall@k, equivalent baseline remains irreproducible, and
the free-tier demo caveat for confidential documents is unchanged.
See `docs/EVAL_PRODUCTION.md`.

## RLS mutation acceptance (28 December 2026, #234)

The six deliberate security breakages from the original
24 December 2026 review were reproduced against an isolated
PostgreSQL 16.16 + pgvector 0.6.0 database (bootstrap, setup SQL
and all migrations applied twice, exactly as the `database-rls`
CI job does; no production database was touched and no
production policy was weakened). Each breakage is a file in
`supabase/tests/mutations/`, applied in the same transaction as
`supabase/tests/rls_isolation.sql` so the failure rolls it back.
`supabase/tests/mutation_checks.sh` now requires the failure to
be the named expected security assertion below: a suite failure
from an unrelated SQL error, or a mutation file with no mapped
expected assertion, fails the script. The unmodified suite
passed twice in a row on the same database before the mutations
and again afterwards, and row level security was verified
re-enabled on `chat_messages`, `document_chunks` and
`file_uploads` after the rollback. `session_limit.sql` also
passed on the same database.

| # | Original breakage | Mutation file | Expected assertion that caught it |
| --- | --- | --- | --- |
| 1 | RLS disabled on `chat_messages` and `document_chunks` | `10_rls_disabled_chat_messages_document_chunks.sql` | `chat_messages read isolation failed` |
| 2 | `chat_files` and `document_chunks` insert policies allow anything | `11_insert_policies_allow_anything.sql` | `linked other file into own chat` |
| 3 | `chat_messages` delete policy open to everyone | `12_chat_messages_delete_open.sql` | `anon deleted chat_messages` |
| 4 | `storage.objects` insert policy allows any folder | `13_storage_insert_any_folder.sql` | `uploaded into other storage folder` |
| 5 | `anon` granted execute on `replace_chat_messages` | `14_anon_execute_replace_chat_messages.sql` | `anon/public can execute replace_chat_messages` |
| 6 | `file_uploads` select policy open to everyone | `01_file_uploads_select_true.sql` | `file_uploads read isolation failed` |

Notes on exact behaviour: for breakage 3 a targeted cross-user
delete is still filtered by the select policy, so the suite
catches the open delete policy in the anonymous matrix
(`anon deleted chat_messages`); the same applies to the
pre-existing chats-update mutation (`anon updated chats`). For
breakage 5 the function also checks chat ownership against
`auth.uid()`, so the behavioural anonymous call still raises
insufficient privilege and the privilege-catalog assertion is
what catches the grant. Two isolation mutations were added so
each half of the combined breakages is proven independently:
`15_document_chunks_insert_allow_anything.sql` (caught by
`inserted chunk for other user`) and
`16_rls_disabled_document_chunks.sql` (caught by
`document_chunks read isolation failed`).

All 16 mutations (the 9 pre-existing scenarios, preserved
unchanged in intent, plus the 7 above) were caught by their
expected assertions on 28 December 2026, and the same checks
run in the `database-rls` CI job on every pull request. The
suite itself covers cross-user reads, inserts, updates, deletes
and ownership reassignment for both users across every
protected table, storage owner-folder isolation, RPC
permissions (behavioural and privilege-catalog), an
unregistered-session matrix and an anonymous matrix, with
positive controls proving each user can still operate on their
own rows.

## Authentication acceptance (28 December 2026, complete)

Historical-key rejection was verified on 28 December 2026 with a
non-destructive request to this project's own Supabase REST root.
Both historical JWTs from commits `2f1dbe2` and `ff2770a` (the
legacy `service_role` and `anon` keys) were extracted and used
only inside the checking process, never printed, logged or
recorded, and each was rejected with HTTP 401. This confirms the
21 December signing-key rotation and HS256 revocation are
effective against the live project. The revoked values remain in
git history by decision; history was not rewritten.

Automated coverage already in the suite: `session_limit.sql`
admits two sessions, blocks a third, proves refresh/heartbeat do
not claim a slot, revocation by handle and revoke-all-others,
revoked-session RLS denial for reads, writes and quota, and
idle-slot reuse; session function/gate/client tests cover
password re-authentication, CAPTCHA token forwarding and
captcha-failure distinction, wrong-password rejection, device
list and confirmation dialogs, and local sign-out when revoked;
reset/forgot tests cover expired-or-used link state, missing
session, token-verifying state, validation, confirmed update and
failed update; sign-out tests cover sidebar (light) and Settings
(dark) entry points, no sign-in flash, Back not restoring
authenticated content, and involuntary loss redirecting with a
notice; routing tests cover protected direct access redirecting
to sign-in with the destination preserved.

Live production evidence recorded 28 December 2026: two Chrome
sessions were admitted and a third session in Safari was blocked
on the device-limit screen. After the revocation fixes in #237
and #239 deployed, the Safari retest passed: password
confirmation and CAPTCHA succeeded and individual remote
revocation of one existing session worked, the new Safari
session was admitted, and the revoked session was denied access
to protected data on reload. The device-limit
password label now reads "Enter your current password" with a
"Current password" placeholder; layout, authentication logic
and security controls are unchanged.

The remaining live checks were then completed and verified by
the operator on production on 28 December 2026, in one pass:
revoked-session API-level denial (protected requests from the
revoked session were denied before any reload), all-device
revocation from a third session with new-session admission and
both other sessions denied, sign-out with browser Back and
protected-route access (`/app/documents` signed out) in both
light and dark themes, and a real password-reset email flow:
reset link used to set a new password (rotating the password
exposed in a 28 December test recording), sign-in with the new
password succeeded, and reusing the same reset link was
rejected. Profile-photo upload, sync across Settings, sidebar
and account menu, cross-device visibility and removal were
also verified live in both themes. No credentials, links or
tokens from these checks are recorded.


## Final security closure audit (28 December 2026)

Development closes after this audit. Scope: authentication,
authorisation, RLS, session revocation, credential handling,
prompt injection, XSS, upload validation, quotas and dependency
vulnerabilities, checked against the 24 December review at
current `main`. No cosmetic, performance or non-security
dependency work was done.

Verified at closure:

- GitHub, checked live 28 December 2026: open Dependabot alerts
  0, code-scanning alerts 0, secret-scanning alerts 0; required
  checks `lint-test-build` and `database-rls` strict with branch
  protection; CI on `main` green. Local `npm audit` endpoint is
  blocked in the audit environment, so dependency evidence is
  the CI full-tree audit gate plus the zero Dependabot alerts.
- RLS: the 17-mutation suite (original six breakages included,
  each failing by its named expected assertion) runs in
  `database-rls` CI on real PostgreSQL + pgvector; see the
  mutation acceptance section above. The avatars bucket policies
  joined the same matrix in #249 and its migration was applied
  to production and verified (private bucket, owner policies,
  active-session restriction) on 28 December 2026.
- Session revocation: live third-session blocking, individual
  remote revocation, new-session admission and revoked-session
  denial on reload verified 28 December 2026 (above). Protected
  functions (gemini, delete-account, avatar) and restrictive RLS
  policies deny revoked sessions at the API and database layers;
  `session_limit.sql` covers revoked read/write/quota denial.
- Credentials: both historical JWTs rejected HTTP 401 live;
  secret key server-side only; benchmark operator allowlist
  fails closed; no credential-shaped fixtures in tests.
- Injection/XSS: server-built prompts, forged assistant history
  dropped, document text delimited as untrusted, markdown images
  never fetched, links restricted to http/https/mailto with
  noopener, no raw-HTML rendering of model output, CSP with
  frame-ancestors none verified on the live site 28 December
  2026. The public-shell crossfade snapshot clones only the
  app's own rendered page with ids, iframes, canvases and typed
  input values stripped.
- Uploads: bucket size/MIME caps, owner-folder policies,
  magic-byte checks before Gemini analysis, server-side avatar
  image validation (structure, dimensions, 2 MB, polyglot and
  truncation rejection), failed/processing documents rejected
  server-side for chat.
- Quotas: durable daily quota fails closed. Closure fix: chat
  now reserves quota before semantic retrieval embeds the query,
  and index-document reserves a chunk-scaled estimate before
  embedding, so a quota-denied request triggers no Gemini spend
  of any kind (previously the query embedding ran first and
  indexing reserved a fixed 4,096 tokens regardless of size).
  Account deletion now caps its request body at 16 KB before
  parsing, matching the session function.
- Monitoring on existing free infrastructure: a daily GitHub
  Actions uptime workflow checks production responds and still
  serves CSP, nosniff and frame-deny headers; failures notify
  through GitHub. Structured Netlify function logs remain the
  investigation source. No new accounts were created.

Outstanding risks and intentional deferrals:

- Not production-ready for confidential documents: Gemini free
  tier by operator decision; demo for non-sensitive documents.
- Leaked-password protection is a paid Supabase feature and
  remains off; Turnstile and the 8-character minimum are on.
- The revoked historical key remains in git history by
  decision; history was not rewritten.
- Four major-version Dependabot PRs (React 19, plugin-react 6,
  ESLint 10, Vitest 5) are deferred: no security advisory, and
  non-security upgrades are out of closure scope.
- Error monitoring (Sentry) and external uptime alerting beyond
  the GitHub workflow need operator account approval and were
  not created. The unauthenticated demo endpoint's rate limits
  are per-instance best-effort; durable demo limiting was
  deferred, with local-answer fallback when Gemini fails.
- Admin bypass on branch protection remains enabled for the
  solo maintainer.
- A rarer parallel-load test flake cannot be ruled out: after
  the timeout fix in #245 the full suite passed 625/625 twice,
  with one earlier post-fix failure uncaptured.

## Final closure (28 December 2026)

All five remaining manual acceptance tests passed live on
production on 28 December 2026 (see Authentication acceptance
above): revoked-session API denial, all-device revocation with
admission, sign-out/Back/protected routes in both themes, real
password reset with sign-in and reused-link rejection (exposed
password rotated), and profile-photo upload/sync/remove in both
themes and across devices.

Against the original 24 December review, every acceptance
criterion is now either satisfied with the evidence above or
explicitly deferred: retention is satisfied for all users by
the scheduled 90-day purge applied live 25 December 2026;
server-side ingestion validation rejects failed/processing
documents in the chat function; benchmark evidence is the
frozen v1.0.0 streaming run with its recorded limitations
(single run, small synthetic corpus, indicative percentiles,
model override not client-verifiable, `retrievalLabelHit` is
not Recall@k, baseline irreproducible). Intentional deferrals
remain: Gemini free tier (non-sensitive demo only, never
confidential production readiness), leaked-password protection
(paid feature), revoked key in git history, four major
dependency upgrades with no advisory, external error monitoring
beyond the free uptime workflow, and durable demo rate limiting.

Feature development is frozen from 28 December 2026. DocChat is
in security-only maintenance: security fixes, dependency
security updates and monitoring upkeep only. No additional
enhancements or refactoring are planned.
