import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migrations = [
  'supabase/migrations/20261221000100_document_chunks_pgvector.sql',
  'supabase/migrations/20261221000300_audit_phase_a.sql',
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

describe('Phase A RPC execute privileges', () => {
  // Supabase default privileges grant EXECUTE to anon on new public
  // functions, and Postgres grants it to PUBLIC on creation. Revoking
  // from public alone leaves the explicit anon grant in place, so each
  // RPC must revoke from both before granting to authenticated.
  const phaseA = migrations[1][1];
  const rpcs = [
    'public.replace_chat_messages(uuid, jsonb)',
    'public.match_document_chunks(extensions.vector, integer, uuid[], double precision)',
    'public.reserve_ai_request(uuid, text, integer, integer, integer)',
    'public.record_ai_usage(uuid, integer, integer, text)',
  ];

  it.each(rpcs)('%s is authenticated-only in the Phase A migration', (sig) => {
    expect(phaseA).toContain(`revoke all on function ${sig} from public`);
    expect(phaseA).toContain(`revoke execute on function ${sig} from anon`);
    expect(phaseA).toContain(`revoke execute on function ${sig} from public`);
    expect(phaseA).not.toContain(`on function ${sig}\n  to anon`);
    expect(phaseA).not.toContain(`on function ${sig} to public`);
    // Revokes must precede the authenticated grant so the final state
    // is authenticated-only even on re-runs (create or replace keeps
    // the existing ACL).
    const grantAt = phaseA.indexOf(`grant execute on function`, phaseA.indexOf(sig));
    expect(phaseA.indexOf(`revoke execute on function ${sig} from anon`))
      .toBeLessThan(grantAt);
    expect(phaseA.indexOf(`revoke execute on function ${sig} from public`))
      .toBeLessThan(grantAt);
  });

  it('match_document_chunks is authenticated-only in the pgvector migration', () => {
    const sql = migrations[0][1];
    const sig =
      'public.match_document_chunks(extensions.vector, integer, uuid[], double precision)';
    expect(sql).toContain(`revoke all on function ${sig} from public`);
    expect(sql).toContain(`revoke execute on function ${sig} from anon`);
    expect(sql).toContain(`revoke execute on function ${sig} from public`);
    expect(sql.indexOf(`revoke execute on function ${sig} from anon`))
      .toBeLessThan(sql.indexOf(`grant execute on function ${sig}`));
  });
});
