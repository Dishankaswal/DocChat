import { beforeEach, describe, expect, it, vi } from 'vitest';
import { syntheticPassword } from './helpers/credentials';

const getUser = vi.fn();
const signInWithPassword = vi.fn();
const rpc = vi.fn();
const adminSignOut = vi.fn();
const createClient = vi.fn();

vi.mock('@supabase/supabase-js', () => ({ createClient }));

const { default: handler, deviceLabelFromUserAgent, decodeVerifiedClaims } =
  await import('../netlify/functions/session.mjs');
const { requireActiveSession } = await import(
  '../netlify/functions/_lib/sessionGuard.mjs'
);

const USER_ID = '11111111-1111-4111-8111-111111111111';
const SESSION_ID = 'a1111111-1111-4111-8111-111111111111';
const HANDLE = 'b2222222-2222-4222-8222-222222222222';

function makeToken(claims: Record<string, unknown> = {}) {
  const encode = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  return [
    encode({ alg: 'ES256', typ: 'JWT' }),
    encode({
      sub: USER_ID,
      session_id: SESSION_ID,
      aud: 'authenticated',
      exp: Math.floor(Date.now() / 1000) + 3600,
      ...claims,
    }),
    'signature',
  ].join('.');
}

function request(
  body: unknown,
  { token = makeToken(), userAgent, headers = {} }: {
    token?: string | null;
    userAgent?: string;
    headers?: Record<string, string>;
  } = {}
) {
  return new Request('https://example.netlify.app/.netlify/functions/session', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(userAgent ? { 'User-Agent': userAgent } : {}),
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

const activeRow = {
  status: 'active',
  code: 'ok',
  sessions: [
    {
      handle: HANDLE,
      deviceLabel: 'Chrome on Windows',
      status: 'active',
      isCurrent: true,
      createdAt: '2026-12-25T00:00:00Z',
      lastSeenAt: '2026-12-25T00:00:00Z',
      expiresAt: '2027-03-25T00:00:00Z',
    },
  ],
  max_sessions: 2,
  active_count: 1,
};

beforeEach(() => {
  vi.clearAllMocks();
  process.env.SUPABASE_URL = 'https://example.supabase.co';
  process.env.SUPABASE_PUBLISHABLE_KEY = 'test-publishable-key';
  process.env.SUPABASE_SECRET_KEY = 'test-secret-key';
  delete process.env.VITE_SUPABASE_URL;
  delete process.env.VITE_SUPABASE_KEY;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;

  createClient.mockImplementation((url, key, options) => {
    if (key === 'test-secret-key') {
      return { rpc, auth: { admin: { signOut: adminSignOut } } };
    }
    if (options?.global?.headers?.Authorization) {
      return { auth: { getUser } };
    }
    return { auth: { signInWithPassword } };
  });
  getUser.mockResolvedValue({
    data: { user: { id: USER_ID, email: 'user@example.com' } },
    error: null,
  });
  rpc.mockResolvedValue({ data: [activeRow], error: null });
  adminSignOut.mockResolvedValue({ error: null });
  signInWithPassword.mockResolvedValue({
    data: {
      user: { id: USER_ID },
      session: { access_token: 'throwaway-token' },
    },
    error: null,
  });
});

describe('session function verification', () => {
  it('rejects non-POST requests', async () => {
    const response = await handler(
      new Request('https://example.netlify.app/.netlify/functions/session')
    );
    expect(response.status).toBe(405);
  });

  it('fails closed with 503 when the secret key is not configured', async () => {
    delete process.env.SUPABASE_SECRET_KEY;
    const response = await handler(request({ action: 'register' }));
    expect(response.status).toBe(503);
    expect((await response.json()).code).toBe('session_registry_unavailable');
    expect(rpc).not.toHaveBeenCalled();
  });

  it('requires a bearer token', async () => {
    const response = await handler(request({ action: 'register' }, { token: null }));
    expect(response.status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('rejects a token the Auth server does not verify', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: { message: 'bad' } });
    const response = await handler(request({ action: 'register' }));
    expect(response.status).toBe(401);
    expect((await response.json()).code).toBe('session_expired');
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    ['mismatched sub', { sub: '99999999-9999-4999-8999-999999999999' }],
    ['missing session_id', { session_id: undefined }],
    ['non-uuid session_id', { session_id: 'not-a-uuid' }],
    ['wrong audience', { aud: 'anon' }],
    ['expired exp', { exp: Math.floor(Date.now() / 1000) - 10 }],
  ])('rejects verified-user token with %s', async (_label, claims) => {
    const response = await handler(
      request({ action: 'register' }, { token: makeToken(claims) })
    );
    expect(response.status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('rejects unknown actions and malformed bodies', async () => {
    expect((await handler(request({ action: 'drop-table' }))).status).toBe(400);
    expect((await handler(request('not json'))).status).toBe(400);
    expect(
      (await handler(request({ action: 'register', pad: 'x'.repeat(20_000) })))
        .status
    ).toBe(413);
  });
});

describe('session function register and heartbeat', () => {
  it('registers using verified claims and a server-derived label, ignoring body identity', async () => {
    const response = await handler(
      request(
        {
          action: 'register',
          user_id: '99999999-9999-4999-8999-999999999999',
          session_id: 'a9999999-9999-4999-8999-999999999999',
          deviceLabel: 'spoofed label',
        },
        {
          userAgent:
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36',
        }
      )
    );
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('register_session', {
      p_user_id: USER_ID,
      p_session_id: SESSION_ID,
      p_device_label: 'Chrome on Windows',
    });
    const body = await response.json();
    expect(body.status).toBe('active');
    expect(body.maxSessions).toBe(2);
    expect(JSON.stringify(body)).not.toContain(SESSION_ID);
  });

  it('returns 403 device_limit with session list data for a third device', async () => {
    rpc.mockResolvedValue({
      data: [
        {
          ...activeRow,
          status: 'blocked',
          code: 'device_limit',
          active_count: 2,
        },
      ],
      error: null,
    });
    const response = await handler(request({ action: 'register' }));
    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body.code).toBe('device_limit');
    expect(body.sessions).toHaveLength(1);
    expect(body.sessions[0].handle).toBe(HANDLE);
  });

  it('reports a revoked session on heartbeat', async () => {
    rpc.mockResolvedValue({
      data: [{ status: 'revoked', code: 'session_revoked', sessions: [] }],
      error: null,
    });
    const response = await handler(request({ action: 'heartbeat' }));
    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe('session_revoked');
    expect(rpc).toHaveBeenCalledWith('heartbeat_session', {
      p_user_id: USER_ID,
      p_session_id: SESSION_ID,
    });
  });

  it('returns 409 for an unregistered heartbeat and 503 on registry error', async () => {
    rpc.mockResolvedValue({
      data: [{ status: 'unregistered', code: 'session_unregistered', sessions: [] }],
      error: null,
    });
    expect((await handler(request({ action: 'heartbeat' }))).status).toBe(409);

    rpc.mockResolvedValue({ data: null, error: { message: 'missing function' } });
    const response = await handler(request({ action: 'register' }));
    expect(response.status).toBe(503);
    expect((await response.json()).code).toBe('session_registry_unavailable');
  });

  it('lists sessions for a blocked caller with 200 and releases own session', async () => {
    rpc.mockResolvedValue({
      data: [{ ...activeRow, status: 'blocked', code: 'device_limit' }],
      error: null,
    });
    const list = await handler(request({ action: 'list' }));
    expect(list.status).toBe(200);
    expect((await list.json()).code).toBe('device_limit');

    rpc.mockResolvedValue({
      data: [{ status: 'released', code: 'ok' }],
      error: null,
    });
    const release = await handler(request({ action: 'release' }));
    expect(release.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith('release_session', {
      p_user_id: USER_ID,
      p_session_id: SESSION_ID,
    });
  });
});

describe('session function revoke', () => {
  it('requires a password and a valid handle', async () => {
    expect(
      (await handler(request({ action: 'revoke', handle: HANDLE }))).status
    ).toBe(400);
    expect(
      (
        await handler(
          request({ action: 'revoke', handle: 'nope', password: 'pw' })
        )
      ).status
    ).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('rejects a wrong password without revoking', async () => {
    signInWithPassword.mockResolvedValue({
      data: { user: null, session: null },
      error: { message: 'Invalid login credentials', code: 'invalid_credentials', status: 400 },
    });
    const response = await handler(
      request({ action: 'revoke', handle: HANDLE, password: 'wrong' })
    );
    expect(response.status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('forwards the captcha token to re-auth and distinguishes captcha failure', async () => {
    rpc.mockResolvedValue({ data: [{ ...activeRow, revoked_count: 1 }], error: null });
    const ok = await handler(request({ action: 'revoke', handle: HANDLE, password: syntheticPassword('a'), captchaToken: 'tok-1' }));
    expect(ok.status).toBe(200);
    expect(signInWithPassword).toHaveBeenCalledWith(expect.objectContaining({ options: { captchaToken: 'tok-1' } }));
    signInWithPassword.mockResolvedValue({ data: { user: null, session: null }, error: { message: 'captcha verification process failed', code: 'captcha_failed', status: 400 } });
    const bad = await handler(request({ action: 'revoke', handle: HANDLE, password: syntheticPassword('a') }));
    expect(bad.status).toBe(401);
    expect((await bad.json()).code).toBe('captcha_failed');
  });

  it('distinguishes rate limiting and upstream failure from a wrong password', async () => {
    signInWithPassword.mockResolvedValue({
      data: { user: null, session: null },
      error: { message: 'Request rate limit reached', code: 'over_request_rate_limit', status: 429 },
    });
    const limited = await handler(
      request({ action: 'revoke', handle: HANDLE, password: syntheticPassword('a'), captchaToken: 'tok-2' })
    );
    expect(limited.status).toBe(429);
    expect((await limited.json()).code).toBe('reauth_rate_limited');
    signInWithPassword.mockResolvedValue({
      data: { user: null, session: null },
      error: { message: 'upstream unavailable', code: 'unexpected_failure', status: 500 },
    });
    const unavailable = await handler(
      request({ action: 'revoke', handle: HANDLE, password: syntheticPassword('a'), captchaToken: 'tok-3' })
    );
    expect(unavailable.status).toBe(503);
    expect((await unavailable.json()).code).toBe('reauth_unavailable');
    expect(rpc).not.toHaveBeenCalled();
  });

  it('revokes one device after password re-auth and kills the throwaway session', async () => {
    rpc.mockResolvedValue({
      data: [{ ...activeRow, revoked_count: 1 }],
      error: null,
    });
    const response = await handler(
      request({ action: 'revoke', handle: HANDLE, password: syntheticPassword('a') })
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.revokedCount).toBe(1);
    expect(body.revocation).toBe('registry');
    expect(body.authSessionsRevoked).toBe(false);
    expect(rpc).toHaveBeenCalledWith('revoke_session', {
      p_user_id: USER_ID,
      p_caller_session_id: SESSION_ID,
      p_target_handle: HANDLE,
      p_revoke_all_others: false,
    });
    // The re-authentication session is signed out locally and never
    // registered, so it cannot consume a slot.
    expect(adminSignOut).toHaveBeenCalledWith('throwaway-token', 'local');
    expect(rpc).not.toHaveBeenCalledWith(
      'register_session',
      expect.anything()
    );
  });

  it('revoke-others also kills other refresh tokens via Auth scope others', async () => {
    rpc.mockResolvedValue({
      data: [{ ...activeRow, revoked_count: 2, active_count: 1 }],
      error: null,
    });
    const token = makeToken();
    const response = await handler(
      request({ action: 'revoke-others', password: syntheticPassword('a') }, { token })
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.authSessionsRevoked).toBe(true);
    expect(body.revocation).toBe('registry_and_auth');
    expect(adminSignOut).toHaveBeenCalledWith(token, 'others');
  });

  it('still succeeds on registry enforcement if Auth sign-out fails', async () => {
    rpc.mockResolvedValue({
      data: [{ ...activeRow, revoked_count: 1 }],
      error: null,
    });
    adminSignOut.mockImplementation(async (jwt, scope) => {
      if (scope === 'others') throw new Error('auth down');
      return { error: null };
    });
    const response = await handler(
      request({ action: 'revoke-others', password: syntheticPassword('a') })
    );
    expect(response.status).toBe(200);
    expect((await response.json()).authSessionsRevoked).toBe(false);
  });

  it('maps target_not_found to 404', async () => {
    rpc.mockResolvedValue({
      data: [{ ...activeRow, code: 'target_not_found', revoked_count: 0 }],
      error: null,
    });
    const response = await handler(
      request({ action: 'revoke', handle: HANDLE, password: syntheticPassword('a') })
    );
    expect(response.status).toBe(404);
  });
});

describe('device label and claim decoding helpers', () => {
  it.each([
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit Safari/604.1', 'Safari on iOS'],
    ['Mozilla/5.0 (Linux; Android 14) Chrome/130.0 Mobile Safari/537.36', 'Chrome on Android'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X) Firefox/130.0', 'Firefox on macOS'],
    ['Mozilla/5.0 (Windows NT 10.0) Chrome/130.0 Safari/537.36 Edg/130.0', 'Edge on Windows'],
    ['', 'Browser on unknown system'],
  ])('labels %s', (ua, label) => {
    expect(deviceLabelFromUserAgent(ua)).toBe(label);
  });

  it('decodes claims and rejects malformed tokens', () => {
    expect(decodeVerifiedClaims(makeToken())?.session_id).toBe(SESSION_ID);
    expect(decodeVerifiedClaims('nope')).toBeNull();
    expect(decodeVerifiedClaims('a.!!!.c')).toBeNull();
  });
});

describe('requireActiveSession guard', () => {
  it('allows an active session', async () => {
    const supabase = { rpc: vi.fn(async () => ({ data: true, error: null })) };
    await expect(requireActiveSession(supabase)).resolves.toEqual({ ok: true });
    expect(supabase.rpc).toHaveBeenCalledWith('session_is_active');
  });

  it('denies an inactive session with 403 session_not_active', async () => {
    const supabase = { rpc: vi.fn(async () => ({ data: false, error: null })) };
    const result = await requireActiveSession(supabase);
    expect(result).toMatchObject({ ok: false, status: 403, code: 'session_not_active' });
  });

  it('fails closed with 503 when the check errors or throws', async () => {
    const errored = {
      rpc: vi.fn(async () => ({ data: null, error: { message: 'missing' } })),
    };
    await expect(requireActiveSession(errored)).resolves.toMatchObject({
      ok: false,
      status: 503,
      code: 'session_registry_unavailable',
    });
    const throwing = {
      rpc: vi.fn(async () => {
        throw new Error('down');
      }),
    };
    await expect(requireActiveSession(throwing)).resolves.toMatchObject({
      ok: false,
      status: 503,
    });
  });
});
