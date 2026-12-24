# Review status (24 December 2026)

This maps the external review of commit `fa6452f` (12 tasks, 15 issues)
to current evidence. It does not claim production readiness for
confidential documents: the operator decision on 24 December 2026 is to
stay on the Gemini free tier and label the deployment a demo for
non-sensitive documents.

## Evidence available to a reviewer

- PRs: #151 trust boundaries, #152 upload/chat-save, #153 verbatim
  extraction, #154 workspace finishing, #155 real-Postgres CI,
  retention, export and live-eval script.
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
  p50 839 ms, p95 4088 ms). It is not the authenticated semantic
  pgvector path; that still needs a user token and document IDs via
  `scripts/eval-live.mjs`.

## 12 tasks

| # | Task | Status | Evidence / remaining gap |
| --- | --- | --- | --- |
| 1 | Revoke leaked key, secret scan | Mostly done | Key revoked 21 Dec 2026 (signing-key rotation, HS256 revoked), recorded in SECURITY.md; full-history gitleaks in CI with allowlist only for the two revoked-key commits. The revoked key remains in git history; history was not rewritten. |
| 2 | Chat saving and RLS | Done | Real Postgres 16 + pgvector CI applies migrations twice and runs two-user/anon isolation; chat-save rollback, selection sync, no re-save on load, queued saves (#152, #155). |
| 3 | Server prompts, durable quotas | Done | Server-built prompts, forged assistant history dropped, quota fails closed with 503, no in-memory fallback (#151). |
| 4 | Retrieval correctness | Mostly done | Mixed indexed/unindexed, threshold and truncation handling; pgvector schema exercised in CI. Live semantic ranking quality still unmeasured. |
| 5 | Document ingestion | Mostly done | Private originals, status, aligned limits, storage errors surfaced, orphan cleanup, failed/processing documents unselectable, verbatim text/PDF text layer, AI-extracted labelling (#152, #153). |
| 6 | Grounding and evals | Partial | Local eval plus demo live results above; authenticated semantic live eval not yet run. |
| 7 | Prompt injection, markdown, CSP | Done | Markdown/link neutralisation; viewer uses in-panel PDF.js instead of framing Supabase, live-verified; CSP tests in suite. |
| 8 | Error handling, observability | Mostly done | Retry, request IDs, stop/retry UI; deletion and upload paths now check errors (#151, #152). |
| 9 | CI hardening | Done | Audit gate, coverage, eval, full-history secret scan, real-Postgres job, branch protection with required checks (#155). |
| 10 | Privacy and retention | Partial by decision | Privacy notice, citation blanking, checked account deletion, 90-day usage purge, JSON export. Free-tier Gemini remains, so non-sensitive demo only. |
| 11 | Frontend restructuring | Mostly done | Hook/data/panel split; dead retrieve action/client removed (#151). Some migration-fallback code remains. |
| 12 | Auth hardening | Mostly done | Reset/resend/Turnstile/recovery built; Turnstile and password minimum verified in dashboard. Leaked-password protection unavailable on free plan. |

## 15 issues

1. Leaked key in history: revoked and documented; still present in
   history by design, no rewrite. Full-history scan allowlists only
   those commits.
2. CSP viewer: fixed with PDF.js rendering, no Supabase iframe.
3. Real-database tests: `database-rls` CI job on Postgres 16 +
   pgvector, migrations applied twice, two-user/anon checks.
4. Account deletion: every storage/row error checked, storage paged
   past 1,000 objects, user kept on failure, tests added.
5. Gemini tier: free tier kept by operator decision; demo and
   non-sensitive labelling in README, SECURITY.md and privacy copy.
6. Extraction honesty: text files verbatim, text PDFs via PDF.js text
   layer with page markers, scanned/image extraction labelled
   AI-extracted, summaries kept out of citable chunks.
7. Evals: local eval unchanged in scope and labelled as such; live
   script plus public-demo results recorded; authenticated semantic
   eval remains open.
8. Upload/selection edges: fixed and tested (#152).
9. Forged history: client assistant turns dropped (#151).
10. Chat-save gaps: rollback, selection sync, no load re-save, queued
    pending save (#152).
11. Migrations: unique timestamps, applied live for the two newest;
    some fallback code remains, so this is partial.
12. Quota fail-open: fails closed in production (#151). No paid
    budget cap exists because the free tier was chosen.
13. Dead code: retrieve action/client removed (#151).
14. Retention/export: 90-day usage purge, stated retention, Settings
    JSON export (#155).
15. Dev vulnerabilities: Vite 6.4.6, Vitest/coverage 4.1.12 and
    transitive updates (postcss, nanoid, rollup, babel, browserslist,
    source-map-js, gaxios override removing glob/minimatch chain);
    GitHub Actions updated. Remaining Dependabot alerts, if any after
    this change merges, should be rechecked on GitHub; npm audit
    registry access was blocked in the local environment, so no local
    audit count is claimed here.

## Honest summary for re-review

Strong prototype / MVP for non-sensitive documents. Not
production-ready for confidential documents while on the Gemini free
tier. Open items are the authenticated semantic live eval, remaining
migration-fallback cleanup, paid-plan auth features, and the revoked
key's presence in history.
