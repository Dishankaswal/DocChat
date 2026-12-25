// Shared active-session check for protected Netlify functions
// (gemini, delete-account). The caller passes a Supabase client
// scoped to the user's access token, so Postgres derives the user
// and session_id from the verified JWT claims inside
// session_is_active(); nothing about the session is taken from the
// request body.
//
// Fail closed: if the registry check itself errors (migration not
// applied, database unreachable), the protected operation is
// refused with 503 rather than allowed through unchecked. A
// definitively inactive session (third device, revoked, released,
// expired, never registered) gets 403 with a stable code the client
// can act on.

export async function requireActiveSession(supabaseAsUser) {
  let data;
  let error;
  try {
    ({ data, error } = await supabaseAsUser.rpc('session_is_active'));
  } catch {
    error = new Error('session check failed');
  }
  if (error || typeof data !== 'boolean') {
    return {
      ok: false,
      status: 503,
      code: 'session_registry_unavailable',
      error: 'Session check is temporarily unavailable. Please try again shortly.',
    };
  }
  if (!data) {
    return {
      ok: false,
      status: 403,
      code: 'session_not_active',
      error:
        'This session is not active. You may be signed in on too many ' +
        'devices, or this device was signed out. Please sign in again.',
    };
  }
  return { ok: true };
}
