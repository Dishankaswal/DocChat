// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import ReactMarkdown from 'react-markdown';
import { render } from '@testing-library/react';
import { safeMarkdownComponents } from '../src/utils/safeMarkdown.tsx';
import { messagesToSavePayload } from '../src/utils/citationPersistence.ts';
import { errorClass, withRetry } from '../netlify/functions/_lib/reliability.mjs';
import { must } from './helpers/dom.ts';

const migration = readFileSync(
  'supabase/migrations/20261221000300_audit_phase_a.sql',
  'utf8'
);
const pgvectorMigration = readFileSync(
  'supabase/migrations/20261221000100_document_chunks_pgvector.sql',
  'utf8'
);
const netlifyToml = readFileSync('netlify.toml', 'utf8');

describe('Phase A migration', () => {
  it('adds sequence, indexed metadata and atomic chat replace', () => {
    expect(migration).toContain('add column if not exists sequence');
    expect(migration).toContain('indexed_at');
    expect(migration).toContain('index_truncated');
    expect(migration).toContain('create or replace function public.replace_chat_messages');
    expect(migration).toContain('unique index if not exists idx_chat_messages_chat_sequence');
  });

  it('checks ownership of both sides of chat_files and document_chunks', () => {
    expect(migration).toContain('file_uploads.id = chat_files.file_id');
    expect(migration).toContain('file_uploads.id = document_chunks.file_id');
    expect(migration).toContain('"Users can delete messages from their chats"');
  });

  it('aligns document_chunks with the live file_id schema', () => {
    for (const sql of [migration, pgvectorMigration]) {
      expect(sql).toContain('file_uploads.id = document_chunks.file_id');
      expect(sql).toContain('filter_file_ids uuid[] default null');
      expect(sql).toContain('match_threshold double precision default 0.35');
      expect(sql).toContain('chunks.file_id = any (filter_file_ids)');
      expect(sql).not.toContain('filter_document_ids');
      expect(sql).not.toContain('chunks.document_id');
      expect(sql).toContain(
        'drop function if exists public.match_document_chunks(extensions.vector, integer, uuid[]);'
      );
    }
    expect(pgvectorMigration).toContain('unique (file_id, chunk_index)');
    expect(migration).toContain(
      'idx_document_chunks_file_chunk_unique'
    );
  });

  it('thresholds semantic search and locks quota reservations', () => {
    expect(migration).toContain('match_threshold double precision default 0.35');
    expect(migration).toContain('pg_advisory_xact_lock');
    expect(migration).toContain('create table if not exists public.ai_usage');
    expect(migration).toContain('revoke insert, update, delete on public.ai_usage');
  });
});

describe('security headers', () => {
  it('sends CSP and hardening headers', () => {
    expect(netlifyToml).toContain("default-src 'self'");
    expect(netlifyToml).toContain("img-src 'self' data: blob: https://*.supabase.co;");
    expect(netlifyToml).toContain("frame-ancestors 'none'");
    expect(netlifyToml).toContain('X-Content-Type-Options = "nosniff"');
    expect(netlifyToml).toContain('Referrer-Policy');
  });
});

describe('safe markdown', () => {
  it('never fetches model-emitted images and blocks unsafe links', () => {
    const { container } = render(
      <ReactMarkdown components={safeMarkdownComponents}>
        {'![x](https://evil.test/a.png?d=secret) [click](javascript:alert(1)) [ok](https://example.com)'}
      </ReactMarkdown>
    );
    expect(container.querySelector('img')).toBeNull();
    expect(container.innerHTML).not.toContain('evil.test');
    expect(container.innerHTML).not.toContain('javascript:');
    const ok = must(container.querySelector('a[href="https://example.com"]'));
    expect(ok.getAttribute('rel')).toContain('noopener');
  });
});

describe('chat save payload', () => {
  it('keeps send order and drops empty/error bubbles', () => {
    const payload = messagesToSavePayload([
      { role: 'user' as const, content: 'hello' },
      { role: 'assistant' as const, content: '' },
      { role: 'assistant' as const, content: 'hi [1]', citations: [{ documentId: 'doc-1', fileName: 'document.pdf', chunkIndex: 0, similarity: 0.9,  citation: 1, content: 'x' }] },
    ]);
    expect(payload.map((m) => m.content)).toEqual(['hello', 'hi [1]']);
  });
});

describe('reliability helpers', () => {
  it('retries transient failures with backoff, then succeeds', async () => {
    const fn = vi.fn()
      .mockRejectedValueOnce(Object.assign(new Error('unavailable'), { status: 503 }))
      .mockResolvedValue('ok');
    await expect(withRetry(fn, { sleepFn: async () => {}, random: () => 0 }))
      .resolves.toBe('ok');
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('does not retry non-transient failures', async () => {
    const fn = vi.fn().mockRejectedValue(new Error('invalid request'));
    await expect(withRetry(fn, { sleepFn: async () => {} })).rejects.toThrow('invalid');
    expect(fn).toHaveBeenCalledOnce();
  });

  it('classifies errors without leaking content', () => {
    expect(errorClass(Object.assign(new Error('quota'), { status: 429 }))).toBe('quota');
    expect(errorClass(new Error('AbortError'))).toBe('aborted');
  });
});
