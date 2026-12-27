// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, } from '@testing-library/react';
import {
  FILE_LIST_COLUMNS,
  blankCitationsForDocument,
  createDocChatRepository,
  fileTokenEstimate,
} from '../src/data/docchatRepository.ts';
import { createAuthRepository } from '../src/data/authRepository.ts';
import { validateAnswerCitations } from '../shared/rag.mjs';
import { evaluateCases, percentile } from '../shared/evalMetrics.mjs';
import { retrieveLocally } from '../shared/rag.mjs';
import PrivacyNotice from '../src/components/PrivacyNotice.tsx';
import { fakeSupabaseClient } from './helpers/fakeClient.ts';
import { must } from './helpers/dom.ts';

vi.mock('../src/supabaseClient.ts', () => ({ default: { auth: {}, from: vi.fn(), rpc: vi.fn() } }));

const migration = readFileSync(
  'supabase/migrations/20261221000400_audit_phase_b.sql',
  'utf8'
);
const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
const { documents, cases } = JSON.parse(
  readFileSync('eval/cases.json', 'utf8')
);

afterEach(() => cleanup());

type ChainCall = { table: string; method: string; args: unknown[] };
type ChainBuilder = Record<string, (...args: unknown[]) => unknown> & {
  single: () => Promise<unknown>;
  then: (resolve: (value: unknown) => unknown) => unknown;
};
function chain(result: unknown, calls: ChainCall[], table: string): ChainBuilder {
  const builder = {} as ChainBuilder;
  for (const method of ['select', 'eq', 'order', 'limit', 'in', 'update', 'delete', 'insert']) {
    builder[method] = (...args: unknown[]) => {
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
    const calls: ChainCall[] = [];
    const client = {
      from: (table: string) =>
        chain(
          { data: [{ file_type: 'application/pdf', file_size: 1024, indexed_at: null, index_truncated: false, chunk_count: 1, storage_path: null, page_count: null, ingestion_status: 'ready' as const, ingestion_error: null, extraction_method: 'verbatim' as const, created_at: null,  id: 'f1', file_name: 'a.txt', token_estimate: 42 }], error: null },
          calls,
          table
        ),
    };
    const repo = createDocChatRepository(fakeSupabaseClient(client));
    const files = await repo.fetchFiles('user-1');
    expect(must(files[0]).token_estimate).toBe(42);
    const select = must(calls.find((c) => c.method === 'select'));
    expect(select.args[0]).not.toContain('extracted_info');
    expect(fileTokenEstimate(must(files[0]))).toBe(42);
    expect(fileTokenEstimate({ file_size: 400, token_estimate: null })).toBe(100);
  });

  it('fails explicitly when a required column is missing', async () => {
    const selects: string[] = [];
    const client = {
      from: () => {
        const builder: Record<string, (...args: never[]) => unknown> = {};
        builder.select = (cols: string) => {
          selects.push(cols);
          return builder;
        };
        builder.eq = () => builder;
        builder.order = () => builder;
        builder.limit = () =>
          Promise.resolve(
{ data: null, error: { message: 'column file_uploads.token_estimate does not exist' } }
          );
        return builder;
      },
    };
    const repo = createDocChatRepository(fakeSupabaseClient(client));
    await expect(repo.fetchFiles('user-1')).rejects.toThrow('token_estimate');
    expect(selects).toHaveLength(1);
    for (const cols of selects) expect(cols).not.toContain('extracted_info');
  });
});

describe('document deletion citation cleanup', () => {
  it('blanks saved citations via RPC after deleting the document', async () => {
    const calls: ChainCall[] = [];
    const client = {
      from: (table: string) => chain({ data: null, error: null }, calls, table),
      rpc: vi.fn(async (name: string, args: unknown) => {
        calls.push({ table: name, method: 'rpc', args: [args] });
        return { data: 2, error: null };
      }),
    };
    const repo = createDocChatRepository(fakeSupabaseClient(client));
    await repo.deleteDocument('user-1', 'file-9');
    expect(client.rpc).toHaveBeenCalledWith('blank_document_citations', {
      p_file_id: 'file-9',
    });
  });

  it('fails explicitly when the blanking RPC is missing', async () => {
    const client = {
      rpc: vi.fn(async () => ({ data: null, error: { message: 'function not found' } })),
      from: () => { throw new Error('must not walk chats'); },
    };
    const repo = createDocChatRepository(fakeSupabaseClient(client));
    await expect(repo.blankSavedCitations('user-1', 'file-9')).rejects.toThrow('function not found');
  });

  it('blanks citations in local message state', () => {
    const messages = [
      { role: 'assistant' as const, content: 'x [1]', citations: [{ chunkIndex: 0, similarity: 0.9,  citation: 1, documentId: 'f1', content: 'excerpt', fileName: 'a.txt' }] },
    ];
    const blanked = blankCitationsForDocument(messages, 'f1');
    expect(must(must(blanked[0]).citations)[0]?.content).toBe('');
    expect(must(messages[0]).citations[0]?.content).toBe('excerpt');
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
    const repo = createAuthRepository(fakeSupabaseClient(client), 'https://example.test');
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
    const answerable = cases.filter((c: { expectDocument?: unknown }) => c.expectDocument);
    const unanswerable = cases.filter((c: { expectDocument?: unknown }) => !c.expectDocument);
    expect(answerable.length).toBeGreaterThanOrEqual(20);
    expect(unanswerable.length).toBeGreaterThanOrEqual(10);
    const report = evaluateCases(
      cases,
      (q: string) => retrieveLocally(q, documents, 3, { maxChars: 220, overlap: 40 }),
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
