import supabase from '../supabaseClient';

// Sessions restored from storage can hold an access token that is
// expired or about to expire (for example after the project's JWT
// signing keys were rotated). Refresh proactively near expiry, and
// let callers force one refresh + retry after a 401.
export async function authHeaders({ forceRefresh = false } = {}) {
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
export async function fetchFunction(path, payload, { signal } = {}) {
  const send = async (forceRefresh) =>
    fetch(path, {
      method: 'POST',
      headers: await authHeaders({ forceRefresh }),
      body: JSON.stringify(payload),
      signal,
    });
  let response = await send(false);
  if (response.status === 401) {
    response = await send(true).catch(() => response);
  }
  return response;
}
