import { describe, expect, it } from 'vitest';
import {
  createRateLimiter,
  validateContents,
} from '../netlify/functions/_lib/validation.mjs';

describe('validateContents', () => {
  it('accepts normal text and inline PDF parts', () => {
    expect(
      validateContents([{ role: 'user', parts: [{ text: 'hello' }] }])
    ).toBeNull();
    expect(
      validateContents([
        {
          role: 'user',
          parts: [
            { inlineData: { mimeType: 'application/pdf', data: 'aGVsbG8=' } },
          ],
        },
      ])
    ).toBeNull();
  });

  it('rejects empty, oversized and malformed requests', () => {
    expect(validateContents([])).toBeTruthy();
    expect(validateContents('nope')).toBeTruthy();
    expect(
      validateContents([{ role: 'system', parts: [{ text: 'x' }] }])
    ).toBeTruthy();
    expect(
      validateContents([
        {
          role: 'user',
          parts: [{ inlineData: { mimeType: 'text/html', data: 'x' } }],
        },
      ])
    ).toBeTruthy();
    expect(
      validateContents(
        Array.from({ length: 51 }, () => ({
          role: 'user',
          parts: [{ text: 'x' }],
        }))
      )
    ).toBeTruthy();
  });
});

describe('createRateLimiter', () => {
  it('allows up to the limit, then blocks until the window passes', () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 60_000 });
    expect(limiter.check('user-1', 0).allowed).toBe(true);
    expect(limiter.check('user-1', 1000).allowed).toBe(true);
    const blocked = limiter.check('user-1', 2000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    expect(limiter.check('user-2', 2000).allowed).toBe(true);
    expect(limiter.check('user-1', 61_000).allowed).toBe(true);
  });
});
