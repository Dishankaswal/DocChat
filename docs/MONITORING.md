# Monitoring recommendation (25 December 2026)

Current state: structured Netlify function logs only; no external alerting.

Minimal free integration, subject to operator account approval:
1. UptimeRobot free (50 monitors, 5-minute checks) for the public URL and
   an SSL-expiry alert. No code or secrets required.
2. Sentry Developer free (1 user, 5,000 errors/month) for frontend and
   Netlify function errors, with release tagging and scrubbing of document
   content, prompts, tokens and email addresses before sending events.
3. Keep Netlify/Supabase logs as the investigation source; alert only on
   repeated downtime or new/high-volume errors to avoid noise.

Do not create accounts or add a DSN without operator approval. Verify
current free-tier limits on vendor pricing pages before signup.
