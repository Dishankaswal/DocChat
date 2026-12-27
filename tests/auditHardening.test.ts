import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(path, 'utf8');

describe('audit hardening (25 Dec 2026)', () => {
  it('pins CI actions and images to immutable versions', () => {
    const ci = read('.github/workflows/ci.yml');
    expect(ci).not.toMatch(/uses: [^@\n]+@v\d/);
    expect(ci).not.toContain('gitleaks:latest');
    expect(ci).toMatch(/zricethezav\/gitleaks:v[\d.]+@sha256:[0-9a-f]{64}/);
    expect(ci).toMatch(/pgvector\/pgvector:pg16@sha256:[0-9a-f]{64}/);
    expect(ci).toContain('npm audit --audit-level=high');
  });

  it('has no pre-migration fallbacks in the repository layer', () => {
    const repo = read('src/data/docchatRepository.ts');
    expect(repo).not.toMatch(/fallback|legacy/i);
    const gemini = read('netlify/functions/gemini.mjs');
    expect(gemini.match(/ingestion_status'/g)).toHaveLength(1);
  });

  it('validates document selection server-side with 4xx responses', () => {
    const gemini = read('netlify/functions/gemini.mjs');
    expect(gemini).toContain("jsonError('Invalid document selection', 400)");
    expect(gemini).toContain("jsonError('One or more selected documents were not found', 404)");
    expect(gemini).toContain("jsonError('One or more selected documents are not ready yet', 409)");
    expect(gemini).toContain(".eq('user_id', user.id)");
  });

  it('schedules idempotent 90-day usage cleanup for all users', () => {
    const migration = read('supabase/migrations/20261225000200_usage_cleanup_schedule.sql');
    expect(migration).toContain('create or replace function public.purge_ai_usage_90d()');
    expect(migration).toContain("interval '90 days'");
    expect(migration).toContain('revoke all on function public.purge_ai_usage_90d() from public, anon, authenticated');
    expect(migration).toContain('cron.unschedule');
    expect(migration).toContain('cron.schedule');
  });
});
