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
