import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getCachedSessions, invalidateSessionsCache, prefetchSessions } from '../src/utils/sessionLimit.ts';

const active: import('../src/types/session.ts').SessionResult = {
  status: 'active', code: 'ok',
  sessions: [{ handle: 'h1', status: 'active', isCurrent: true }],
  maxSessions: 2, activeCount: 1, revokedCount: null,
  authSessionsRevoked: null, error: '',
};

describe('active sessions cache', () => {
  beforeEach(() => invalidateSessionsCache());
  it('deduplicates concurrent prefetches into one request', async () => {
    let resolve: ((value: typeof active) => void) | undefined;
    const client = { list: vi.fn(() => new Promise<typeof active>((r) => { resolve = r; })) };
    const a = prefetchSessions(client); const b = prefetchSessions(client);
    resolve?.(active);
    await expect(a).resolves.toBe(active); await expect(b).resolves.toBe(active);
    expect(client.list).toHaveBeenCalledTimes(1);
    expect(getCachedSessions()?.fresh).toBe(true);
  });
  it('serves fresh cache without a request, revalidates when forced', async () => {
    const client = { list: vi.fn(async () => active) };
    await prefetchSessions(client);
    await prefetchSessions(client);
    expect(client.list).toHaveBeenCalledTimes(1);
    await prefetchSessions(client, { force: true });
    expect(client.list).toHaveBeenCalledTimes(2);
  });
  it('invalidation drops cache and ignores in-flight results', async () => {
    let resolve: ((value: typeof active) => void) | undefined;
    const client = { list: vi.fn(() => new Promise<typeof active>((r) => { resolve = r; })) };
    const pending = prefetchSessions(client);
    invalidateSessionsCache();
    resolve?.(active); await pending;
    expect(getCachedSessions()).toBeNull();
  });
  it('does not cache non-active results', async () => {
    const client = { list: vi.fn(async (): Promise<import('../src/types/session.ts').SessionResult> => ({ ...active, status: 'revoked', sessions: [] })) };
    await prefetchSessions(client);
    expect(getCachedSessions()).toBeNull();
  });
});
