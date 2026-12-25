# Review status (updated 25 December 2026)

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
  semantic path still needs a user token and document IDs via
  `scripts/eval-live.mjs`; that remains blocked on credentials.

## 12 tasks

| # | Task | Status | Evidence / remaining gap |
| --- | --- | --- | --- |
| 1 | Revoke leaked key, secret scan | Mostly done | Key revoked 21 Dec 2026 (signing-key rotation, HS256 revoked), recorded in SECURITY.md; full-history gitleaks in CI with allowlist only for the two revoked-key commits. The revoked key remains in git history; history was not rewritten. |
| 2 | Chat saving and RLS | Done | Real Postgres 16 + pgvector CI applies migrations twice and runs two-user/anon isolation; chat-save rollback, selection sync, no re-save on load, queued saves (#152, #155). |
| 3 | Server prompts, durable quotas | Done | Server-built prompts, forged assistant history dropped, quota fails closed with 503, no in-memory fallback (#151). |
| 4 | Retrieval correctness | Mostly done | Mixed indexed/unindexed, threshold and truncation handling; pgvector schema exercised in CI. Live semantic ranking quality still unmeasured. |
| 5 | Document ingestion | Mostly done | Private originals, status, aligned limits, storage errors surfaced, orphan cleanup, failed/processing documents unselectable, verbatim text/PDF text layer, AI-extracted labelling (#152, #153). |
| 6 | Grounding and evals | Partial | Local lexical + semantic-simulation evals and demo live results above; authenticated production eval prepared (3-doc corpus, 24 cases, docs/EVAL_PRODUCTION.md) but blocked on DOCCHAT_TOKEN/DOCCHAT_DOCUMENT_IDS env credentials. |
| 7 | Prompt injection, markdown, CSP | Done | Markdown/link neutralisation; viewer uses in-panel PDF.js instead of framing Supabase, live-verified; CSP tests in suite. |
| 8 | Error handling, observability | Mostly done | Retry, request IDs, stop/retry UI; deletion and upload paths now check errors (#151, #152). |
| 9 | CI hardening | Done | Audit gate, coverage, eval, full-history secret scan, real-Postgres job, branch protection with required checks (#155). |
| 10 | Privacy and retention | Partial by decision | Privacy notice, citation blanking, checked account deletion, JSON export, and scheduled all-user 90-day usage purge (`purge_ai_usage_90d`, daily pg_cron when enabled in dashboard; migration re-run needed after enabling). Free-tier Gemini remains, so non-sensitive demo only. |
| 11 | Frontend restructuring | Done | Hook/data/panel split; dead retrieve action/client removed (#151); pre-migration fallbacks removed in #170, missing migrations fail explicitly. |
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
    fallbacks removed in #170; missing migrations fail explicitly.
12. Quota fail-open: fails closed in production (#151). No paid
    budget cap exists because the free tier was chosen.
13. Dead code: retrieve action/client removed (#151).
14. Retention/export: 90-day usage purge, stated retention, Settings
    JSON export (#155).
15. Dev vulnerabilities: Dependabot open alerts 0 on 25 Dec 2026;
    full npm audit (including dev, high+) is now a CI gate (#170),
    which caught and fixed parse5 via an 8.1.1 override. Semver dev transitive updated to 6.3.2 via override for GHSA-rfgr-cjwv-66j6; CI audit verifies. Actions/images are pinned to SHAs/digests (#170).
    One secret-scanning alert remains open: the revoked historical
    key in git history (see issue 1).

## Honest summary for re-review

Strong prototype / MVP for non-sensitive documents. Not
production-ready for confidential documents while on the Gemini free
tier. Open/blocked items: authenticated semantic live eval (needs
token/document IDs), paid-plan auth features,
production dashboard re-verification (CAPTCHA/password/session
settings were verified 24-25 Dec; no destructive production tests
were run), and the revoked key's presence in history. Monitoring:
structured logs only; minimal free UptimeRobot + Sentry plan in docs/MONITORING.md, blocked on operator account approval.
