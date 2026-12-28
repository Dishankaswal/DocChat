import supabase from '../supabaseClient';

export interface AuthHeadersOptions {
  forceRefresh?: boolean;
}

export interface FetchFunctionOptions {
  signal?: AbortSignal;
}

// Sessions restored from storage can hold an access token that is
// expired or about to expire (for example after the project's JWT
// signing keys were rotated). Refresh proactively near expiry, and
// let callers force one refresh + retry after a 401.
export async function authHeaders({ forceRefresh = false }: AuthHeadersOptions = {}): Promise<Record<string, string>> {
  let {
    data: { session },
    error,
  } = await supabase.auth.getSession();
  const expiresSoon =
    session?.expires_at && session.expires_at * 1000 < Date.now() + 60_000;
  if (!error && session && (forceRefresh || expiresSoon)) {
    const refreshed = await supabase.auth.refreshSession();
    if (!refreshed.error && refreshed.data.session) {
      session = refreshed.data.session;
    } else if (forceRefresh) {
      error = refreshed.error;
    }
  }
  if (error || !session?.access_token) {
    throw new Error('Your session has expired. Please sign in again.');
  }
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${session.access_token}`,
  };
}

// POST JSON to a Netlify function with the session token. On a 401
// (stale token), refresh the session once and retry the request.
export async function fetchFunction(
  path: string,
  payload: unknown,
  { signal }: FetchFunctionOptions = {}
): Promise<Response> {
  const send = async (forceRefresh: boolean): Promise<Response> =>
    fetch(path, {
      method: 'POST',
      headers: await authHeaders({ forceRefresh }),
      body: JSON.stringify(payload),
      signal,
    });
  let response = await send(false);
  if (response.status === 401) {
    // Only a stale access token is worth a refresh-and-retry. A 401
    // from password re-authentication (captcha_failed or
    // password_confirmation_failed) must not be retried: the retry
    // would resend the same single-use CAPTCHA token, guaranteeing
    // a misleading verification error, and would count a second
    // password attempt toward the server lockout for one click.
    const code = await response.clone().json()
      .then((body: { code?: unknown }) => body?.code)
      .catch(() => undefined);
    if (code !== 'captcha_failed' && code !== 'password_confirmation_failed') {
      response = await send(true).catch(() => response);
    }
  }
  return response;
}
