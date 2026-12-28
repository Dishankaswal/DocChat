// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/supabaseClient.ts', () => ({
  default: {
    auth: {
      getSession: async () => ({
        data: { session: { access_token: 'test-access-token', expires_at: 9999999999 } },
        error: null,
      }),
      refreshSession: async () => ({
        data: { session: { access_token: 'test-access-token-2', expires_at: 9999999999 } },
        error: null,
      }),
    },
  },
}));

import { fetchFunction } from '../src/utils/authHeaders.ts';

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => vi.restoreAllMocks());

describe('fetchFunction 401 handling', () => {
  it('does not retry a captcha_failed 401 with the spent token', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ error: 'Complete the verification below and try again.', code: 'captcha_failed' }, 401));
    vi.stubGlobal('fetch', fetchMock);
    const response = await fetchFunction('/.netlify/functions/session', { action: 'revoke' });
    expect(response.status).toBe(401);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not retry a password_confirmation_failed 401', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ error: 'Password confirmation failed.', code: 'password_confirmation_failed' }, 401));
    vi.stubGlobal('fetch', fetchMock);
    const response = await fetchFunction('/.netlify/functions/session', { action: 'revoke-others' });
    expect(response.status).toBe(401);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('still refreshes and retries once for a stale access token', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ error: 'expired', code: 'session_expired' }, 401))
      .mockResolvedValueOnce(jsonResponse({ status: 'active' }, 200));
    vi.stubGlobal('fetch', fetchMock);
    const response = await fetchFunction('/.netlify/functions/session', { action: 'register' });
    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
