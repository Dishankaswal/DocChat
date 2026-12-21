import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migrations = [
  'supabase/migrations/20261221_document_chunks_pgvector.sql',
  'supabase/migrations/20261221_audit_phase_a.sql',
].map((path) => [path, readFileSync(path, 'utf8')]);

describe('pgvector migrations', () => {
  it.each(migrations)(
    '%s resolves pgvector from the extensions schema',
    (_path, sql) => {
      // Live Supabase installs pgvector in `extensions`, so a function
      // pinned to search_path = public cannot resolve the <=> operator.
      expect(sql).toContain(
        'create extension if not exists vector with schema extensions'
      );
      expect(sql).toContain('query_embedding extensions.vector(768)');
      expect(sql).toContain('set search_path = public, extensions');
      expect(sql).toContain('OPERATOR(extensions.<=>)');
      // No bare cosine operator or unqualified vector type may remain.
      expect(sql).not.toMatch(/(?<!extensions\.)<=>/);
      expect(sql).not.toMatch(/(?<!extensions\.)\bvector\(768\)/);
      expect(sql).not.toMatch(/match_document_chunks\(vector,/);
    }
  );

  it('keeps non-pgvector functions on a public-only search_path', () => {
    const audit = migrations[1][1];
    // replace_chat_messages, reserve_ai_request, record_ai_usage do not
    // use pgvector, so they must not gain the extensions schema.
    expect(audit.match(/set search_path = public\n/g)).toHaveLength(3);
    expect(audit.match(/set search_path = public, extensions/g)).toHaveLength(1);
  });
});
