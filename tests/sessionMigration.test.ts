import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const sql = readFileSync(
  'supabase/migrations/20261225000100_session_registry.sql',
  'utf8'
);
const dbTests = readFileSync('supabase/tests/session_limit.sql', 'utf8');

describe('session registry migration', () => {
  it('keys the registry by user and Auth session_id, with no IP identity', () => {
    expect(sql).toContain('unique (user_id, session_id)');
    expect(sql).toContain('references auth.users (id) on delete cascade');
    expect(sql).not.toMatch(/\bip_address\b|\binet\b/);
  });

  it('serialises slot claims per user with an advisory transaction lock', () => {
    expect(sql).toContain(
      "pg_advisory_xact_lock(hashtext('session_registry:' || p_user_id::text))"
    );
    for (const fn of ['register_session', 'revoke_session', 'release_session']) {
      const body = sql.slice(sql.indexOf(`function public.${fn}`));
      expect(body).toContain('perform public.session_registry_lock(p_user_id)');
    }
  });

  it('keeps registry mutations service-role-only', () => {
    const sigs = [
      'public.register_session(uuid, uuid, text)',
      'public.heartbeat_session(uuid, uuid)',
      'public.list_sessions(uuid, uuid)',
      'public.release_session(uuid, uuid)',
      'public.revoke_session(uuid, uuid, uuid, boolean)',
    ];
    for (const sig of sigs) {
      expect(sql).toContain(
        `revoke all on function ${sig}\n  from public, anon, authenticated`
      );
      expect(sql).toContain(`grant execute on function ${sig}\n  to service_role`);
      expect(sql).not.toContain(`on function ${sig}\n  to authenticated`);
    }
    expect(sql).toContain(
      'revoke all on table public.session_registry from public, anon, authenticated'
    );
  });

  it('derives the checked session from JWT claims only', () => {
    expect(sql).toContain("auth.jwt() ->> 'session_id'");
    expect(sql).toContain('create or replace function public.session_is_active()');
    expect(sql).toContain(
      'grant execute on function public.session_is_active()\n  to authenticated, service_role'
    );
  });

  it('adds restrictive active-session policies to every user-data table', () => {
    for (const table of [
      'file_uploads',
      'chats',
      'chat_messages',
      'chat_files',
      'document_chunks',
      'ai_usage',
    ]) {
      expect(sql).toContain(`'${table}'`);
    }
    expect(sql).toContain('as restrictive for all to authenticated');
    expect(sql).toContain('using ((select public.session_is_active()))');
    expect(sql).toContain('create policy "Active session required" on storage.objects');
  });

  it('guards the security-definer quota RPC with the session check', () => {
    const reserve = sql.slice(sql.indexOf('function public.reserve_ai_request'));
    expect(reserve).toContain('if not public.session_is_active() then');
  });

  it('never returns another session id in the session list', () => {
    const list = sql.slice(
      sql.indexOf('function public.session_registry_list'),
      sql.indexOf('function public.session_is_active')
    );
    expect(list).toContain("'handle', id");
    expect(list).not.toContain("'sessionId'");
    expect(list).not.toContain("'session_id', session_id");
  });

  it('ships DB checks for the limit, revocation, RLS and expiry', () => {
    for (const phrase of [
      'third session not blocked',
      'refresh consumed a slot',
      'revoked session can read chats',
      'unregistered session can read chats',
      'idle-expired slot was not reusable',
      'absolute expiry not enforced',
      'Session limit checks passed',
    ]) {
      expect(dbTests).toContain(phrase);
    }
  });
});
