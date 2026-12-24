// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, } from '@testing-library/react';
import {
  FILE_LIST_COLUMNS,
  blankCitationsForDocument,
  createDocChatRepository,
  fileTokenEstimate,
} from '../src/data/docchatRepository.js';
import { createAuthRepository } from '../src/data/authRepository.js';
import { validateAnswerCitations } from '../shared/rag.mjs';
import { evaluateCases, percentile } from '../shared/evalMetrics.mjs';
import { retrieveLocally } from '../shared/rag.mjs';
import PrivacyNotice from '../src/components/PrivacyNotice.jsx';

vi.mock('../src/supabaseClient.js', () => ({ default: { auth: {}, from: vi.fn(), rpc: vi.fn() } }));

const migration = readFileSync(
  'supabase/migrations/20261221000400_audit_phase_b.sql',
  'utf8'
);
const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
const { documents, cases } = JSON.parse(
  readFileSync('eval/cases.json', 'utf8')
);

afterEach(() => cleanup());

function chain(result, calls, table) {
  const builder = {};
  for (const method of ['select', 'eq', 'order', 'limit', 'in', 'update', 'delete', 'insert']) {
    builder[method] = (...args) => {
      calls.push({ table, method, args });
      return builder;
    };
  }
  builder.single = () => Promise.resolve(result);
  builder.then = (resolve) => resolve(result);
  return builder;
}

describe('document list query', () => {
  it('never selects extracted_info and uses the stored token estimate', async () => {
    expect(FILE_LIST_COLUMNS).not.toContain('extracted_info');
    expect(FILE_LIST_COLUMNS).toContain('token_estimate');
    const calls = [];
    const client = {
      from: (table) =>
        chain(
          { data: [{ id: 'f1', file_name: 'a.txt', token_estimate: 42 }], error: null },
          calls,
          table
        ),
    };
    const repo = createDocChatRepository(client);
    const files = await repo.fetchFiles('user-1');
    expect(files[0].token_estimate).toBe(42);
    const select = calls.find((c) => c.method === 'select');
    expect(select.args[0]).not.toContain('extracted_info');
    expect(fileTokenEstimate(files[0])).toBe(42);
    expect(fileTokenEstimate({ file_size: 400 })).toBe(100);
  });

  it('falls back to older column shapes without fetching text', async () => {
    const selects = [];
    const client = {
      from: () => {
        const builder = {};
        builder.select = (cols) => {
          selects.push(cols);
          return builder;
        };
        builder.eq = () => builder;
        builder.order = () => builder;
        builder.limit = () =>
          Promise.resolve(
            selects.length < 3
              ? { data: null, error: { message: 'column file_uploads.token_estimate does not exist' } }
              : { data: [{ id: 'f1' }], error: null }
          );
        return builder;
      },
    };
    const repo = createDocChatRepository(client);
    await expect(repo.fetchFiles('user-1')).resolves.toEqual([{ id: 'f1' }]);
    expect(selects).toHaveLength(3);
    for (const cols of selects) expect(cols).not.toContain('extracted_info');
  });
});

describe('document deletion citation cleanup', () => {
  it('blanks saved citations via RPC after deleting the document', async () => {
    const calls = [];
    const client = {
      from: (table) => chain({ data: null, error: null }, calls, table),
      rpc: vi.fn(async (name, args) => {
        calls.push({ rpc: name, args });
        return { data: 2, error: null };
      }),
    };
    const repo = createDocChatRepository(client);
    await repo.deleteDocument('user-1', 'file-9');
    expect(client.rpc).toHaveBeenCalledWith('blank_document_citations', {
      p_file_id: 'file-9',
    });
  });

  it('falls back to blanking citations chat by chat pre-migration', async () => {
    const updates = [];
    const client = {
      rpc: vi.fn(async () => ({ data: null, error: { message: 'function not found' } })),
      from: (table) => {
        if (table === 'chats') {
          return chain({ data: [{ id: 'c1' }], error: null }, [], table);
        }
        const builder = chain(
          {
            data: [
              {
                id: 'm1',
                citations: [
                  { citation: 1, documentId: 'file-9', content: 'secret excerpt', fileName: 'a.txt' },
                  { citation: 2, documentId: 'other', content: 'keep me', fileName: 'b.txt' },
                ],
              },
            ],
            error: null,
          },
          [],
          table
        );
        builder.update = (payload) => {
          updates.push(payload);
          return builder;
        };
        return builder;
      },
    };
    const repo = createDocChatRepository(client);
    await repo.blankSavedCitations('user-1', 'file-9');
    expect(updates).toHaveLength(1);
    expect(updates[0].citations[0]).toMatchObject({ content: '', fileName: 'Deleted document' });
    expect(updates[0].citations[1].content).toBe('keep me');
  });

  it('blanks citations in local message state', () => {
    const messages = [
      { role: 'assistant', content: 'x [1]', citations: [{ citation: 1, documentId: 'f1', content: 'excerpt', fileName: 'a.txt' }] },
    ];
    const blanked = blankCitationsForDocument(messages, 'f1');
    expect(blanked[0].citations[0].content).toBe('');
    expect(messages[0].citations[0].content).toBe('excerpt');
  });

  it('migration adds token_estimate and the blanking RPC', () => {
    expect(migration).toContain('add column if not exists token_estimate');
    expect(migration).toContain('create or replace function public.blank_document_citations');
    expect(migration).toContain('security invoker');
    expect(migration).toContain("grant execute on function public.blank_document_citations(uuid)");
    // Supabase default privileges grant EXECUTE to anon on new public
    // functions; revoking from public alone leaves anon able to call it.
    expect(migration).toContain(
      'revoke execute on function public.blank_document_citations(uuid) from anon'
    );
    expect(migration).toContain(
      'revoke execute on function public.blank_document_citations(uuid) from public'
    );
    // Revokes must come before the authenticated grant so the final
    // state is authenticated-only.
    expect(migration.indexOf('from anon')).toBeLessThan(
      migration.indexOf('grant execute on function public.blank_document_citations')
    );
  });
});

describe('auth recovery actions', () => {
  it('requests reset and resend with redirect back to this origin', async () => {
    const client = {
      auth: {
        resetPasswordForEmail: vi.fn(async () => ({ error: null })),
        resend: vi.fn(async () => ({ error: null })),
        updateUser: vi.fn(async () => ({ error: null })),
      },
    };
    const repo = createAuthRepository(client, 'https://example.test');
    await repo.requestPasswordReset('jane@example.com');
    expect(client.auth.resetPasswordForEmail).toHaveBeenCalledWith(
      'jane@example.com',
      { redirectTo: 'https://example.test' }
    );
    await repo.resendVerification('jane@example.com');
    expect(client.auth.resend).toHaveBeenCalledWith({
      type: 'signup',
      email: 'jane@example.com',
      options: { emailRedirectTo: 'https://example.test' },
    });
    await repo.updatePassword('new-password-123');
    expect(client.auth.updateUser).toHaveBeenCalledWith({ password: 'new-password-123' });
  });
});

describe('stronger RAG eval', () => {
  it('covers 20+ answerable paraphrases and 10 unanswerable questions', () => {
    const answerable = cases.filter((c) => c.expectDocument);
    const unanswerable = cases.filter((c) => !c.expectDocument);
    expect(answerable.length).toBeGreaterThanOrEqual(20);
    expect(unanswerable.length).toBeGreaterThanOrEqual(10);
    const report = evaluateCases(
      cases,
      (q) => retrieveLocally(q, documents, 3, { maxChars: 220, overlap: 40 }),
      3
    );
    expect(report.recallAtK).toBeGreaterThanOrEqual(0.9);
    expect(report.unanswerableCorrect).toBe(unanswerable.length);
    expect(report.latencyP95Ms).toBeGreaterThanOrEqual(report.latencyP50Ms);
  });

  it('percentile picks p50/p95 from sorted latencies', () => {
    const values = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    expect(percentile(values, 50)).toBe(5);
    expect(percentile(values, 95)).toBe(10);
    expect(percentile([], 95)).toBe(0);
  });

  it('validates citation numbers against the retrieved set', () => {
    const citations = [{ citation: 1 }, { citation: 2 }];
    expect(validateAnswerCitations('Rent is 650 [1].', citations)).toEqual({
      cited: [1],
      invalid: [],
      uncited: [2],
      ok: true,
    });
    const bad = validateAnswerCitations('Claim [9] and [2].', citations);
    expect(bad.ok).toBe(false);
    expect(bad.invalid).toEqual([9]);
  });
});

describe('privacy notice and CI gates', () => {
  it('gives a short plain-English privacy overview', () => {
    const { container } = render(<PrivacyNotice />);
    fireEvent.click(screen.getByText(/Privacy & how your documents/));
    expect(container.querySelectorAll('.privacy-notice-body li')).toHaveLength(3);
    expect(screen.getByText(/only your account can access them/)).toBeTruthy();
    expect(screen.getByText(/sent to Google Gemini/)).toBeTruthy();
    expect(screen.getByText(/don.t upload sensitive documents/)).toBeTruthy();
    expect(screen.getByText(/delete a document, or your whole account/)).toBeTruthy();
  });

  it('CI audits production deps and runs coverage', () => {
    expect(ci).toContain('npm run audit:prod');
    expect(ci).toContain('npm run test:coverage');
  });
});
