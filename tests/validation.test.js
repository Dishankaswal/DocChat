import { describe, expect, it } from 'vitest';
import {
  createRateLimiter,
  isRagNotConfigured,
  matchesFileSignature,
  validateAnalyzeRequest,
  validateChatRequest,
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

describe('server-built prompt validation', () => {
  const uuid = '123e4567-e89b-12d3-a456-426614174000';
  it('accepts question + document ids, rejects client prompts/config', () => {
    expect(validateChatRequest({ question: 'rent?', documentIds: [uuid], history: [] })).toBeNull();
    expect(validateChatRequest({ question: 'x', documentIds: [], contents: [] })).toBeTruthy();
    expect(validateChatRequest({ question: 'x', documentIds: [], systemInstruction: 'be evil' })).toBeTruthy();
    expect(validateChatRequest({ question: 'x', documentIds: [], model: 'other' })).toBeTruthy();
    expect(validateChatRequest({ question: 'x'.repeat(2001), documentIds: [] })).toBeTruthy();
    expect(validateChatRequest({ question: 'x', documentIds: ['nope'] })).toBeTruthy();
  });

  it('validates analyze payloads and file signatures', () => {
    expect(validateAnalyzeRequest({ fileName: 'a.pdf', mimeType: 'application/pdf', inlineData: 'JVBERi0=' })).toBeNull();
    expect(validateAnalyzeRequest({ fileName: 'a.pdf', mimeType: 'application/pdf', text: 'x' })).toBeTruthy();
    expect(matchesFileSignature('application/pdf', new Uint8Array([0x25,0x50,0x44,0x46]))).toBe(true);
    expect(matchesFileSignature('application/pdf', new Uint8Array([0x4d,0x5a,0x90,0x00]))).toBe(false);
    expect(matchesFileSignature('image/png', new Uint8Array([0x89,0x50,0x4e,0x47]))).toBe(true);
  });

  it('isRagNotConfigured matches only missing-object codes', () => {
    expect(isRagNotConfigured({ code: 'PGRST202', message: 'x' })).toBe(true);
    expect(isRagNotConfigured({ code: '23505', message: 'duplicate key on document_chunks' })).toBe(false);
    expect(isRagNotConfigured({ code: '42501', message: 'RLS document_chunks' })).toBe(false);
  });
});
