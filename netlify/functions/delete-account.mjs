// Self-serve account deletion. The secret/service key exists only
// in Netlify env (never repo/browser); without it this returns 501
// and the UI explains deletion is unavailable. Requires a valid
// session, password re-authentication and typed DELETE confirmation.
import { createClient } from '@supabase/supabase-js';
import { requireActiveSession } from './_lib/sessionGuard.mjs';
import { classifyReauthError, logReauthFailure } from './_lib/reauthError.mjs';

const json = (body, status) => Response.json(body, { status });
const attempts = new Map();

export function deletionConfigured(env = process.env) {
  return Boolean(env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY);
}

export default async function handler(request) {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const publishable = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_KEY;
  const secret = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !publishable) return json({ error: 'Server configuration error' }, 500);
  if (!secret) return json({ error: 'Account deletion is not enabled yet. Contact the site owner.' }, 501);

  // Cap the body before parsing, matching the session function: the
  // payload is a confirmation word, a password and a CAPTCHA token.
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > 16_384)
    return json({ error: 'Request is too large' }, 413);
  let body;
  try { body = JSON.parse(raw); } catch { return json({ error: 'Invalid JSON body' }, 400); }
  if (body?.confirm !== 'DELETE' || typeof body?.password !== 'string' || !body.password)
    return json({ error: 'Type DELETE and re-enter your password to confirm.' }, 400);

  const token = request.headers.get('authorization')?.replace(/^Bearer /, '');
  if (!token) return json({ error: 'Unauthorized' }, 401);
  const asUser = createClient(url, publishable, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: { user }, error } = await asUser.auth.getUser(token);
  if (error || !user?.email) return json({ error: 'Unauthorized' }, 401);

  // A revoked or over-limit session cannot delete the account, even
  // with the password: it must sign in again within the limit.
  const sessionCheck = await requireActiveSession(asUser);
  if (!sessionCheck.ok)
    return json({ error: sessionCheck.error, code: sessionCheck.code }, sessionCheck.status);

  const recent = (attempts.get(user.id) || []).filter((t) => Date.now() - t < 900_000);
  if (recent.length >= 5) return json({ error: 'Too many attempts. Try again later.' }, 429);

  // Re-authenticate: a stolen session alone cannot delete the account.
  const reauth = createClient(url, publishable, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: signed, error: signError } = await reauth.auth.signInWithPassword({
    email: user.email, password: body.password,
    ...(body.captchaToken ? { options: { captchaToken: body.captchaToken } } : {}),
  });
  if (signError || signed?.user?.id !== user.id) {
    const classified = classifyReauthError(signError);
    logReauthFailure('delete_account', signError, classified);
    if (classified.countAttempt) {
      recent.push(Date.now()); attempts.set(user.id, recent);
    }
    return json({ error: classified.error, code: classified.code }, classified.status);
  }

  const admin = createClient(url, secret, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  // Kill the throwaway re-authentication session; it is never
  // registered, so it must not linger as a live auth session.
  if (signed.session?.access_token) {
    await admin.auth.admin
      .signOut(signed.session.access_token, 'local')
      .catch(() => {});
  }
  try {
    // Storage originals and profile pictures first. Page through
    // every object and check every result: supabase-js returns
    // errors instead of throwing, and the auth user must survive if
    // any cleanup step fails. The avatars bucket only exists after
    // migration 20261228000100, so a missing bucket there is not a
    // cleanup failure; any other error still aborts deletion.
    for (const bucket of ['documents', 'avatars']) {
      for (;;) {
        const { data: objects, error: listError } = await admin.storage
          .from(bucket).list(user.id, { limit: 1000, offset: 0 });
        if (listError) {
          const message = String(listError.message || '').toLowerCase();
          if (bucket === 'avatars' &&
              (message.includes('bucket not found') ||
               listError.statusCode === '404' || listError.status === 404)) {
            break;
          }
          throw listError;
        }
        if (!objects?.length) break;
        const { error: removeError } = await admin.storage.from(bucket)
          .remove(objects.map((o) => `${user.id}/${o.name}`));
        if (removeError) throw removeError;
      }
    }
    // Explicit row cleanup; do not rely on FK cascades being set.
    for (const table of ['document_chunks', 'chats', 'file_uploads', 'ai_usage', 'session_registry']) {
      const { error: rowError } = await admin.from(table).delete().eq('user_id', user.id);
      if (rowError) throw rowError;
    }
    const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
    if (deleteError) throw deleteError;
  } catch {
    return json({ error: 'Account deletion failed. Please retry or contact the site owner.' }, 500);
  }
  return json({ deleted: true }, 200);
}
