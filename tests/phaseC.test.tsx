import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { chunkText, formatCitationSource, retrieveLocally } from '../shared/rag.mjs';
import { sanitizeCitations } from '../src/utils/citationPersistence';
import { createAuthRepository } from '../src/data/authRepository';
import handler, { deletionConfigured } from '../netlify/functions/delete-account.mjs';
import { fakeSupabaseClient } from './helpers/fakeClient.ts';

vi.mock('../src/supabaseClient.ts', () => ({ default: { auth: {}, from: vi.fn(), rpc: vi.fn() } }));
const migration = readFileSync('supabase/migrations/20261221000500_audit_phase_c.sql', 'utf8');

describe('page citations', () => {
  it('tracks original pages and never merges across pages', () => {
    const chunks = chunkText('[[page 1]]\n\nRent is 500 dollars weekly.\n\n[[page 2]]\n\nBond is 2000 dollars held.');
    expect(chunks.map((c) => c.pageNumber)).toEqual([1, 2]);
    expect(chunks[0].content).not.toContain('[[page');
    expect(formatCitationSource({ citation: 1, fileName: 'lease.pdf', chunkIndex: 1, pageNumber: 2 }))
      .toContain('page 2');
    const found = retrieveLocally('bond held', [
      { id: 'd1', file_name: 'lease.pdf', extracted_info: '[[page 3]]\n\nBond is 2000 dollars held in trust.' },
    ]);
    expect(found[0].pageNumber).toBe(3);
    expect(sanitizeCitations([{ content: 'x', pageNumber: 3 }])[0].pageNumber).toBe(3);
  });
});

describe('phase C migration', () => {
  it('private bucket, owner-folder policies, status and page columns', () => {
    expect(migration).toContain("'documents','documents',false,4194304");
    expect(migration).toContain("(storage.foldername(name))[1]=auth.uid()::text");
    expect(migration).toContain('ingestion_status');
    expect(migration).toContain('page_number integer');
    expect(migration).toContain('revoke execute on function public.match_document_chunks');
    expect(migration).not.toMatch(/to anon|public=true/);
  });
});

describe('captcha token plumbing', () => {
  it('passes captchaToken to signUp/signIn/reset/resend', async () => {
    const auth = {
      signUp: vi.fn(async (_arg: { options?: { captchaToken?: string } }) => ({})),
      signInWithPassword: vi.fn(async (_arg: { options?: { captchaToken?: string } }) => ({})),
      resetPasswordForEmail: vi.fn(async (_email: string, _opts?: { captchaToken?: string }) => ({})),
      resend: vi.fn(async (_arg: { options?: { captchaToken?: string } }) => ({})),
    };
    const repo = createAuthRepository(fakeSupabaseClient({ auth }), 'https://example.test');
    await repo.signUp({ email: 'a@b.co', password: 'password1', firstName: 'A', lastName: 'B', captchaToken: 'tok' });
    expect(auth.signUp.mock.calls[0]?.[0].options?.captchaToken).toBe('tok');
    await repo.signIn({ email: 'a@b.co', password: 'x', captchaToken: 'tok' });
    expect(auth.signInWithPassword.mock.calls[0]?.[0].options?.captchaToken).toBe('tok');
    await repo.requestPasswordReset('a@b.co', 'tok');
    expect(auth.resetPasswordForEmail.mock.calls[0]?.[1]?.captchaToken).toBe('tok');
    await repo.resendVerification('a@b.co', 'tok');
    expect(auth.resend.mock.calls[0]?.[0].options?.captchaToken).toBe('tok');
  });
});

describe('account deletion function', () => {
  it('gracefully unavailable without secret env; requires confirm', async () => {
    expect(deletionConfigured({})).toBe(false);
    expect(deletionConfigured({ SUPABASE_SECRET_KEY: 'x' })).toBe(true);
    const res = await handler(new Request('https://x.test/', { method: 'POST', body: '{}' }));
    expect([400, 500, 501]).toContain(res.status);
    const get = await handler(new Request('https://x.test/', { method: 'GET' }));
    expect(get.status).toBe(405);
  });

  it('rejects oversized bodies before parsing or authentication', async () => {
    const saved = { ...process.env };
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_PUBLISHABLE_KEY = 'test-publishable-key';
    process.env.SUPABASE_SECRET_KEY = 'test-secret-key';
    try {
      const res = await handler(new Request('https://x.test/', {
        method: 'POST',
        body: JSON.stringify({ confirm: 'DELETE', password: 'x'.repeat(20_000) }),
      }));
      expect(res.status).toBe(413);
    } finally {
      process.env = saved;
    }
  });
});
