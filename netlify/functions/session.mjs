// Server-side session registry gateway: enforces a maximum of 2
// active sessions per user (see
// supabase/migrations/20261225000100_session_registry.sql).
//
// Trust model:
//   * The caller's access token is verified with auth.getUser(),
//     which asks the Auth server whether the user and the session
//     named by the token's session_id claim still exist. Only after
//     that succeeds are the token's claims decoded, and the decoded
//     sub / session_id / exp / aud are cross-checked before use.
//     Decoding an unverified token would prove nothing; decoding
//     the exact string getUser() just verified is safe.
//   * user_id and session_id sent in the request body are ignored.
//     A client cannot register, heartbeat or revoke a session it
//     does not hold a verified token for.
//   * Registry mutations run through service-role-only RPCs with
//     the secret key from Netlify env. Revoking another session
//     additionally requires password re-authentication, so a stolen
//     access token alone cannot kick the user's other devices or
//     claim their slot. The throwaway session that password
//     re-authentication creates is signed out immediately and is
//     never registered, so it never consumes a slot.
//   * No token, password or other device's session_id is ever
//     returned or logged. Session lists carry an opaque handle,
//     a coarse device label derived here from the user agent, and
//     timestamps. No IP address is stored or used for identity.
//
// Without SUPABASE_SECRET_KEY this returns 503 and the client must
// fail closed (not enter the workspace): a session limit that
// silently disables itself when misconfigured is not a limit.
import { createClient } from '@supabase/supabase-js';
import { classifyReauthError, logReauthFailure } from './_lib/reauthError.mjs';

const MAX_BODY_BYTES = 16_384;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTIONS = new Set([
  'register',
  'heartbeat',
  'list',
  'release',
  'revoke',
  'revoke-others',
]);

// Best-effort burst protection for password attempts, mirroring
// delete-account. The durable limit is the registry itself.
const passwordAttempts = new Map();

function json(body, status) {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

// Coarse, display-only device label. Order matters: Edge and Opera
// user agents also contain "Chrome", Chrome on iOS contains
// "Safari", and Android contains "Linux".
export function deviceLabelFromUserAgent(userAgent = '') {
  const ua = String(userAgent);
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\/|Opera/.test(ua)
      ? 'Opera'
      : /Firefox\/|FxiOS/.test(ua)
        ? 'Firefox'
        : /CriOS|Chrome\/|Chromium\//.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua)
            ? 'Safari'
            : 'Browser';
  const os = /iPhone|iPad|iPod/.test(ua)
    ? 'iOS'
    : /Android/.test(ua)
      ? 'Android'
      : /Windows/.test(ua)
        ? 'Windows'
        : /Mac OS X|Macintosh/.test(ua)
          ? 'macOS'
          : /CrOS/.test(ua)
            ? 'ChromeOS'
            : /Linux/.test(ua)
              ? 'Linux'
              : 'unknown system';
  return `${browser} on ${os}`.slice(0, 80);
}

// Decode claims from a token that auth.getUser() has ALREADY
// verified in this request. Never call this on an unverified token
// and never trust the result without the cross-checks in the
// handler (sub matches the verified user, session_id is a UUID,
// exp is in the future, aud is authenticated).
export function decodeVerifiedClaims(token) {
  const parts = String(token).split('.');
  if (parts.length !== 3) return null;
  try {
    const payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = payload.padEnd(
      payload.length + ((4 - (payload.length % 4)) % 4),
      '='
    );
    return JSON.parse(Buffer.from(padded, 'base64').toString('utf8'));
  } catch {
    return null;
  }
}

function sessionPayload(row, extra = {}) {
  return {
    status: row.status,
    code: row.code,
    sessions: Array.isArray(row.sessions) ? row.sessions : [],
    maxSessions: row.max_sessions ?? 2,
    activeCount: row.active_count ?? null,
    ...extra,
  };
}

// Map a registry row to an HTTP response. Blocked is 403 with the
// full session list so the device-limit screen can offer
// "sign out another device" without a second round trip.
function registryResponse(row, extra = {}) {
  if (!row || typeof row.status !== 'string') {
    return json(
      {
        error: 'Session registry is temporarily unavailable.',
        code: 'session_registry_unavailable',
      },
      503
    );
  }
  const body = sessionPayload(row, extra);
  if (row.status === 'active' || row.status === 'released') {
    return json(body, 200);
  }
  if (row.status === 'blocked') {
    return json(
      {
        ...body,
        error:
          'You are already signed in on 2 devices. Sign out another ' +
          'device to continue on this one.',
      },
      403
    );
  }
  if (row.status === 'unregistered') {
    return json(
      { ...body, error: 'This session is not registered yet.' },
      409
    );
  }
  // revoked / expired
  return json(
    {
      ...body,
      error: 'This session has ended. Please sign in again.',
    },
    403
  );
}

async function rpcRow(admin, fn, args) {
  const { data, error } = await admin.rpc(fn, args);
  if (error) return null;
  return Array.isArray(data) ? data[0] : data;
}

export default async function handler(request) {
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const publishable =
    process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_KEY;
  const secret =
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !publishable) {
    return json({ error: 'Server configuration error' }, 500);
  }
  if (!secret) {
    return json(
      {
        error: 'Session registry is not enabled yet.',
        code: 'session_registry_unavailable',
      },
      503
    );
  }

  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
    return json({ error: 'Request is too large' }, 413);
  }
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: 'Invalid JSON body' }, 400);
  }
  if (!ACTIONS.has(body?.action)) {
    return json({ error: 'Unsupported action' }, 400);
  }

  const authHeader = request.headers.get('authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return json({ error: 'Unauthorized', code: 'session_expired' }, 401);
  }
  const token = authHeader.substring(7);

  const asUser = createClient(url, publishable, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const {
    data: { user },
    error: userError,
  } = await asUser.auth.getUser(token);
  if (userError || !user) {
    return json(
      {
        error: 'Your session has expired. Please sign in again.',
        code: 'session_expired',
      },
      401
    );
  }

  // The token is verified; now its claims may be read, with
  // cross-checks. session_id is the registry key: one sign-in is
  // one session_id, and refresh rotation keeps it.
  const claims = decodeVerifiedClaims(token);
  const audience = Array.isArray(claims?.aud) ? claims.aud : [claims?.aud];
  if (
    !claims ||
    claims.sub !== user.id ||
    !UUID_RE.test(claims.session_id || '') ||
    !audience.includes('authenticated') ||
    typeof claims.exp !== 'number' ||
    claims.exp * 1000 <= Date.now()
  ) {
    return json(
      {
        error: 'Your session has expired. Please sign in again.',
        code: 'session_expired',
      },
      401
    );
  }
  const sessionId = claims.session_id;

  const admin = createClient(url, secret, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (body.action === 'register') {
    const row = await rpcRow(admin, 'register_session', {
      p_user_id: user.id,
      p_session_id: sessionId,
      p_device_label: deviceLabelFromUserAgent(
        request.headers.get('user-agent')
      ),
    });
    return registryResponse(row);
  }
  if (body.action === 'heartbeat') {
    const row = await rpcRow(admin, 'heartbeat_session', {
      p_user_id: user.id,
      p_session_id: sessionId,
    });
    return registryResponse(row);
  }
  if (body.action === 'list') {
    const row = await rpcRow(admin, 'list_sessions', {
      p_user_id: user.id,
      p_session_id: sessionId,
    });
    // Listing is allowed for a blocked session (it drives the
    // device-limit screen), so a blocked list is still a 200 with
    // code device_limit rather than an error.
    if (row?.status === 'blocked') return json(sessionPayload(row), 200);
    return registryResponse(row);
  }
  if (body.action === 'release') {
    const row = await rpcRow(admin, 'release_session', {
      p_user_id: user.id,
      p_session_id: sessionId,
    });
    return registryResponse(row);
  }

  // revoke / revoke-others: password re-authentication first.
  if (!body.password || typeof body.password !== 'string') {
    return json(
      { error: 'Re-enter your password to sign out another device.' },
      400
    );
  }
  if (body.action === 'revoke' && !UUID_RE.test(body.handle || '')) {
    return json({ error: 'Choose a device to sign out.' }, 400);
  }
  if (!user.email) {
    return json({ error: 'Password confirmation failed.' }, 401);
  }
  const recent = (passwordAttempts.get(user.id) || []).filter(
    (t) => Date.now() - t < 900_000
  );
  if (recent.length >= 5) {
    return json({ error: 'Too many attempts. Try again later.' }, 429);
  }

  const reauth = createClient(url, publishable, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: signed, error: signError } =
    await reauth.auth.signInWithPassword({
      email: user.email,
      password: body.password,
      // Supabase Auth CAPTCHA (Turnstile) is enabled: without the
      // token collected in the confirmation dialog this always
      // failed and was masked as a wrong password.
      ...(body.captchaToken ? { options: { captchaToken: body.captchaToken } } : {}),
    });
  if (signError || signed?.user?.id !== user.id) {
    const classified = classifyReauthError(signError);
    logReauthFailure('session_revoke', signError, classified);
    if (classified.countAttempt) {
      recent.push(Date.now()); passwordAttempts.set(user.id, recent);
    }
    return json({ error: classified.error, code: classified.code }, classified.status);
  }
  // Kill the throwaway re-authentication session immediately. It is
  // never registered, so it cannot consume a slot or read data, but
  // leaving live auth sessions behind is still wrong. Best effort:
  // registry enforcement does not depend on it.
  if (signed.session?.access_token) {
    await admin.auth.admin
      .signOut(signed.session.access_token, 'local')
      .catch(() => {});
  }

  const row = await rpcRow(admin, 'revoke_session', {
    p_user_id: user.id,
    p_caller_session_id: sessionId,
    p_target_handle: body.action === 'revoke' ? body.handle : null,
    p_revoke_all_others: body.action === 'revoke-others',
  });
  if (!row) return registryResponse(row);
  if (row.code === 'target_not_found') {
    return json(
      {
        ...sessionPayload(row),
        error: 'That device is no longer signed in.',
      },
      404
    );
  }
  if (row.code === 'caller_not_registered') {
    return json(
      {
        ...sessionPayload(row),
        error: 'This session has ended. Please sign in again.',
      },
      403
    );
  }

  // Revoking one named session can only be enforced in the registry
  // (there is no Auth Admin API to delete a session by id); RLS and
  // the protected functions deny it immediately, and its next
  // heartbeat tells its client to sign out. Revoking all others can
  // additionally kill their refresh tokens through the Auth API
  // using this caller's verified token with scope "others".
  let authSessionsRevoked = false;
  if (body.action === 'revoke-others') {
    const { error } = await admin.auth.admin
      .signOut(token, 'others')
      .catch(() => ({ error: new Error('signOut failed') }));
    authSessionsRevoked = !error;
  }
  return registryResponse(row, {
    revokedCount: row.revoked_count ?? 0,
    authSessionsRevoked,
    revocation:
      body.action === 'revoke-others' ? 'registry_and_auth' : 'registry',
  });
}
