# Security Policy

## Reporting a vulnerability

Please do not open a public issue for security problems. Use GitHub's
private vulnerability reporting for this repository if it is enabled, or
contact the maintainer through the GitHub profile linked in the README.

## Secrets

- Never commit `.env` files or real API keys.
- `GEMINI_API_KEY` is server-side only (Netlify Functions) and must never
  use the `VITE_` prefix.
- Only the Supabase publishable/anon key may be exposed to the browser;
  user data is protected by Row Level Security. Never expose a Supabase
  service-role/secret key in frontend code.
- If a key is ever committed or leaked, rotate/revoke it immediately —
  deleting it from the latest commit is not enough.

## Revoked legacy key (2026-12-21)

A legacy Supabase service_role key was committed in early history
(commits `2f1dbe2` and `ff2770a`). It was revoked on 2026-12-21 by
rotating the project signing keys and revoking the previous HS256
key; the default secret key was deleted. `.gitleaks.toml` allowlists
only those two commits so full-history scans stay meaningful. The
current secret key exists only in Netlify environment variables.

## GitGuardian incident 44253977 (2026-12-27)

The password-like string flagged in PR #162 (commit `f8eee88`) was
investigated and classified as a synthetic test fixture: it appeared
only in mocked session tests, was never sent to a real service, and
is not a credential for any account, so there was nothing to revoke
or rotate. Hardcoded password fixtures in the affected tests were
replaced with locally generated synthetic values
(`tests/helpers/credentials.ts`). No secret-detection suppression was
added and Git history was not rewritten.

## Known limitations

- The public deployment is a demo for non-sensitive documents. It
  uses the Gemini free tier unless the operator configures a paid
  key; check Google's current Gemini API terms before uploading
  anything confidential. Operator decision on 2026-12-24: stay on the free tier.
- Dependency audit findings are tracked through Dependabot, and CI
  gates both production and full-tree npm audit at high severity.


## Retention scheduling

AI usage records are purged after 90 days for all users by
`purge_ai_usage_90d()` (service-role only), scheduled daily via
pg_cron when the extension is enabled in the Supabase dashboard.
Enable pg_cron (Database > Extensions) and re-run migration
`20261225000200_usage_cleanup_schedule.sql` to activate the schedule.

Revocation evidence: signing-key rotation and HS256 revocation on 2026-12-21, gitleaks allowlist limited to the two historical commits, and the GitHub secret-scanning alert for the revoked key resolved as revoked on 2026-12-27. History was not rewritten.

## Security audit remediation (2026-12-27)

Live GitHub checks on 2026-12-27: Dependabot alerts 0, code-scanning
alerts 0, CI on main green. The single secret-scanning alert (revoked
legacy key above) was resolved with resolution `revoked`. Ten stale
superseded Dependabot branches were deleted; four open major-version
Dependabot PRs (React 19, ESLint 10, plugin-react 6, Vitest 5) are
deferred as nonessential upgrades with no stated security advisory,
to be assessed individually. GitGuardian incident 44253977 remains a
verified false positive (see above) pending dashboard marking.
Full-history gitleaks and npm audit gates run in CI; local npm audit
endpoint was unavailable in the remediation environment.

## Benchmark operator access (2026-12-27)

The authenticated benchmark runner (`/app/eval`) and benchmark-marked
CLI requests are restricted to operators named in the server
environment variables `BENCHMARK_OPERATOR_EMAILS` and/or
`BENCHMARK_OPERATOR_USER_IDS` (comma-separated; email matching is
case-insensitive). Enforcement is server-side in the Gemini
function after authentication, email confirmation and the
active-session check, before quota or generation, and fails closed
when neither variable is set. An unlinked route or client flag is
never the control. Allowlist values, tokens and document IDs are
not logged, returned or exported; benchmark exports are redacted
metrics only. Authentication, RLS, quotas, rate limits and CORS
are unchanged, and normal chat without a benchmark marker is
unaffected.
