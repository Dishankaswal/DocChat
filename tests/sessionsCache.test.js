import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getCachedSessions, invalidateSessionsCache, prefetchSessions } from '../src/utils/sessionLimit.js';

const active = { status: 'active', sessions: [{ handle: 'h1', status: 'active', isCurrent: true }], maxSessions: 2 };

describe('active sessions cache', () => {
  beforeEach(() => invalidateSessionsCache());
  it('deduplicates concurrent prefetches into one request', async () => {
    let resolve;
    const client = { list: vi.fn(() => new Promise((r) => { resolve = r; })) };
    const a = prefetchSessions(client); const b = prefetchSessions(client);
    resolve(active);
    await expect(a).resolves.toBe(active); await expect(b).resolves.toBe(active);
    expect(client.list).toHaveBeenCalledTimes(1);
    expect(getCachedSessions().fresh).toBe(true);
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
    let resolve;
    const client = { list: vi.fn(() => new Promise((r) => { resolve = r; })) };
    const pending = prefetchSessions(client);
    invalidateSessionsCache();
    resolve(active); await pending;
    expect(getCachedSessions()).toBeNull();
  });
  it('does not cache non-active results', async () => {
    const client = { list: vi.fn(async () => ({ status: 'revoked', sessions: [], maxSessions: 2 })) };
    await prefetchSessions(client);
    expect(getCachedSessions()).toBeNull();
  });
});
