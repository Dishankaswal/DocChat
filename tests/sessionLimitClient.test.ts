import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SessionLimitError,
  createSessionLimit,
  decodeOwnSessionId,
  startSessionHeartbeat,
} from '../src/utils/sessionLimit.ts';

function response(body: unknown, status = 200): Response {
  return Response.json(body, { status });
}

const blockedBody = {
  status: 'blocked',
  code: 'device_limit',
  sessions: [
    {
      handle: 'b2222222-2222-4222-8222-222222222222',
      deviceLabel: 'Chrome on Windows',
      status: 'active',
      isCurrent: false,
      lastSeenAt: '2026-12-25T00:00:00Z',
    },
  ],
  maxSessions: 2,
  activeCount: 2,
  error: 'You are already signed in on 2 devices.',
};

describe('createSessionLimit', () => {
  it('registers without sending any client-chosen identity', async () => {
    const send = vi.fn(async () =>
      response({ status: 'active', code: 'ok', sessions: [], maxSessions: 2, activeCount: 1 })
    );
    const client = createSessionLimit({ send });
    const result = await client.register();
    expect(result.status).toBe('active');
    expect(send).toHaveBeenCalledWith('/.netlify/functions/session', {
      action: 'register',
    });
  });

  it('returns device_limit as data, not an exception', async () => {
    const client = createSessionLimit({
      send: async () => response(blockedBody, 403),
    });
    const result = await client.register();
    expect(result.status).toBe('blocked');
    expect(result.code).toBe('device_limit');
    expect(result.sessions[0].deviceLabel).toBe('Chrome on Windows');
    expect(result.maxSessions).toBe(2);
  });

  it('returns revoked heartbeat as data so the app can sign out', async () => {
    const client = createSessionLimit({
      send: async () =>
        response({ status: 'revoked', code: 'session_revoked', sessions: [] }, 403),
    });
    await expect(client.heartbeat()).resolves.toMatchObject({
      status: 'revoked',
      code: 'session_revoked',
    });
  });

  it('throws a coded error when the registry is unavailable (fail closed)', async () => {
    const client = createSessionLimit({
      send: async () =>
        response(
          { error: 'not enabled', code: 'session_registry_unavailable' },
          503
        ),
    });
    await expect(client.register()).rejects.toMatchObject({
      name: 'SessionLimitError',
      code: 'session_registry_unavailable',
      status: 503,
    });
  });

  it('throws a coded error on network failure', async () => {
    const client = createSessionLimit({
      send: async () => {
        throw new Error('offline');
      },
    });
    await expect(client.heartbeat()).rejects.toBeInstanceOf(SessionLimitError);
    await expect(client.heartbeat()).rejects.toMatchObject({
      code: 'session_network_error',
    });
  });

  it('sends handle, password and captcha token for revoke, password and token for revoke-others', async () => {
    const send = vi.fn(async () =>
      response({ status: 'active', code: 'ok', sessions: [], revokedCount: 1 })
    );
    const client = createSessionLimit({ send });
    await client.revoke('b2222222-2222-4222-8222-222222222222', 'pw');
    expect(send).toHaveBeenLastCalledWith('/.netlify/functions/session', {
      action: 'revoke',
      handle: 'b2222222-2222-4222-8222-222222222222',
      password: 'pw',
    });
    await client.revokeOthers('pw');
    expect(send).toHaveBeenLastCalledWith('/.netlify/functions/session', {
      action: 'revoke-others',
      password: 'pw',
    });
    // Turnstile token rides along when the dialog collected one.
    await client.revoke('b2222222-2222-4222-8222-222222222222', 'pw', 'tok-123');
    expect(send).toHaveBeenLastCalledWith('/.netlify/functions/session', {
      action: 'revoke',
      handle: 'b2222222-2222-4222-8222-222222222222',
      password: 'pw',
      captchaToken: 'tok-123',
    });
    await client.revokeOthers('pw', 'tok-456');
    expect(send).toHaveBeenLastCalledWith('/.netlify/functions/session', {
      action: 'revoke-others',
      password: 'pw',
      captchaToken: 'tok-456',
    });
    await client.release();
    expect(send).toHaveBeenLastCalledWith('/.netlify/functions/session', {
      action: 'release',
    });
  });
});

describe('decodeOwnSessionId', () => {
  it('reads the session_id claim for register deduplication only', () => {
    const payload = Buffer.from(
      JSON.stringify({ session_id: 'a1111111-1111-4111-8111-111111111111' })
    ).toString('base64url');
    expect(decodeOwnSessionId(`header.${payload}.signature`)).toBe(
      'a1111111-1111-4111-8111-111111111111'
    );
    expect(decodeOwnSessionId('garbage')).toBeNull();
    expect(decodeOwnSessionId(null)).toBeNull();
  });
});

describe('startSessionHeartbeat', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('beats on the interval and when the tab becomes visible, then stops', async () => {
    vi.useFakeTimers();
    const client = {
      heartbeat: vi.fn(async (): Promise<import('../src/types/session.ts').SessionResult> => ({
        status: 'active', code: 'ok', sessions: [], maxSessions: 2,
        activeCount: 1, revokedCount: null, authSessionsRevoked: null, error: '',
      })),
    };
    const onStatus = vi.fn();
    const listeners: Record<string, () => void> = {};
    const doc = {
      visibilityState: 'visible' as DocumentVisibilityState,
      addEventListener: (name: 'visibilitychange', fn: () => void) => {
        listeners[name] = fn;
      },
      removeEventListener: (name: 'visibilitychange') => {
        delete listeners[name];
      },
    };
    const stop = startSessionHeartbeat({
      client,
      onStatus,
      intervalMs: 60_000,
      doc,
    });

    await vi.advanceTimersByTimeAsync(60_000);
    expect(client.heartbeat).toHaveBeenCalledTimes(1);
    expect(onStatus).toHaveBeenCalledWith(expect.objectContaining({ status: 'active', code: 'ok' }));

    listeners.visibilitychange();
    await vi.advanceTimersByTimeAsync(0);
    expect(client.heartbeat).toHaveBeenCalledTimes(2);

    stop();
    expect(listeners.visibilitychange).toBeUndefined();
    await vi.advanceTimersByTimeAsync(180_000);
    expect(client.heartbeat).toHaveBeenCalledTimes(2);
  });

  it('reports heartbeat failures without ending the session', async () => {
    vi.useFakeTimers();
    const failure = new SessionLimitError('down', {
      code: 'session_registry_unavailable',
    });
    const client = {
      heartbeat: vi.fn(async () => {
        throw failure;
      }),
    };
    const onStatus = vi.fn();
    const onError = vi.fn();
    const stop = startSessionHeartbeat({
      client,
      onStatus,
      onError,
      intervalMs: 1000,
      doc: null,
    });
    await vi.advanceTimersByTimeAsync(1000);
    expect(onError).toHaveBeenCalledWith(failure);
    expect(onStatus).not.toHaveBeenCalled();
    stop();
  });
});
