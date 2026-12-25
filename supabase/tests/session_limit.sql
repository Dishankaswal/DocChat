-- Session-limit checks. Any failed assertion raises and fails CI.
-- Run after bootstrap, setup SQL, all migrations and
-- rls_isolation.sql, as the CI superuser. Service-role RPCs are
-- called as role service_role (created by the migration guard on
-- plain Postgres, present on hosted Supabase); RLS checks run as
-- role authenticated with test.uid / test.session_id settings,
-- mirroring how bootstrap.sql fakes auth.uid() and auth.jwt().
\set ON_ERROR_STOP on

insert into auth.users values
  ('33333333-3333-3333-3333-333333333333'),
  ('44444444-4444-4444-4444-444444444444')
on conflict do nothing;
delete from public.session_registry
 where user_id in ('33333333-3333-3333-3333-333333333333',
                   '44444444-4444-4444-4444-444444444444');
insert into public.chats (id, user_id, title)
values ('dddddddd-dddd-dddd-dddd-dddddddddddd',
        '33333333-3333-3333-3333-333333333333', 'C chat')
on conflict (id) do nothing;

-- Two sessions admitted, third blocked, refresh of an existing
-- session never consumes another slot.
set role service_role;
do $$
declare
  r record;
  u uuid := '33333333-3333-3333-3333-333333333333';
  s1 uuid := 'a1111111-1111-4111-8111-111111111111';
  s2 uuid := 'a2222222-2222-4222-8222-222222222222';
  s3 uuid := 'a3333333-3333-4333-8333-333333333333';
begin
  select * into r from public.register_session(u, s1, 'Chrome on Windows');
  if r.status <> 'active' or r.active_count <> 1 then
    raise exception 'first session not admitted: %', r;
  end if;
  select * into r from public.register_session(u, s2, 'Safari on iPhone');
  if r.status <> 'active' or r.active_count <> 2 then
    raise exception 'second session not admitted: %', r;
  end if;
  -- Reload / token refresh: same session_id, still 2 active.
  select * into r from public.register_session(u, s1, 'Chrome on Windows');
  if r.status <> 'active' or r.active_count <> 2 then
    raise exception 'refresh consumed a slot: %', r;
  end if;
  select * into r from public.register_session(u, s3, 'Firefox on Linux');
  if r.status <> 'blocked' or r.code <> 'device_limit'
     or r.active_count <> 2 or r.max_sessions <> 2 then
    raise exception 'third session not blocked: %', r;
  end if;
  -- Device-limit UI data: labels and handles, never a session_id.
  if r.sessions::text like '%' || s1::text || '%'
     or r.sessions::text like '%' || s2::text || '%' then
    raise exception 'session list leaks a session_id';
  end if;
  if not (r.sessions @> '[{"deviceLabel":"Chrome on Windows","status":"active"}]') then
    raise exception 'session list missing device label: %', r.sessions;
  end if;
  -- Heartbeat does not let a blocked session claim a slot.
  select * into r from public.heartbeat_session(u, s3);
  if r.status <> 'blocked' then
    raise exception 'blocked heartbeat claimed a slot: %', r;
  end if;
  -- A different user is unaffected by this user's limit.
  select * into r from public.register_session(
    '44444444-4444-4444-4444-444444444444', s1, 'Chrome on Windows');
  if r.status <> 'active' then
    raise exception 'other user blocked by this user limit: %', r;
  end if;
end $$;
reset role;

-- Blocked third session revokes the second by handle and claims the
-- freed slot in the same transaction.
set role service_role;
do $$
declare
  r record;
  u uuid := '33333333-3333-3333-3333-333333333333';
  s2 uuid := 'a2222222-2222-4222-8222-222222222222';
  s3 uuid := 'a3333333-3333-4333-8333-333333333333';
  target uuid;
begin
  select (elem ->> 'handle')::uuid into target
  from public.list_sessions(u, s3) l,
       jsonb_array_elements(l.sessions) elem
  where elem ->> 'deviceLabel' = 'Safari on iPhone';
  if target is null then raise exception 'no handle for second session'; end if;

  select * into r from public.revoke_session(u, s3, target, false);
  if r.status <> 'active' or r.revoked_count <> 1 or r.active_count <> 2 then
    raise exception 'revoke-and-claim failed: %', r;
  end if;
  -- Revoked session is told so, and cannot resurrect by registering.
  select * into r from public.heartbeat_session(u, s2);
  if r.status <> 'revoked' or r.code <> 'session_revoked' then
    raise exception 'revoked heartbeat not reported: %', r;
  end if;
  select * into r from public.register_session(u, s2, 'Safari on iPhone');
  if r.status <> 'revoked' then
    raise exception 'revoked session resurrected: %', r;
  end if;
  -- Revoking a handle that is not an active/blocked other session
  -- (here: the caller's own handle) changes nothing.
  select (elem ->> 'handle')::uuid into target
  from public.list_sessions(u, s3) l,
       jsonb_array_elements(l.sessions) elem
  where (elem ->> 'isCurrent')::boolean;
  select * into r from public.revoke_session(u, s3, target, false);
  if r.code <> 'target_not_found' or r.revoked_count <> 0 then
    raise exception 'self-revoke by handle was allowed: %', r;
  end if;
end $$;
reset role;

-- RLS: the revoked session's still-valid JWT reads and writes
-- nothing; the active session works. This is the immediate-denial
-- property PostgREST alone does not provide.
set role authenticated;
select set_config('test.uid', '33333333-3333-3333-3333-333333333333', false);
select set_config('test.session_id', 'a2222222-2222-4222-8222-222222222222', false);
do $$ begin
  if public.session_is_active() then
    raise exception 'revoked session reported active';
  end if;
  if exists (select 1 from public.chats) then
    raise exception 'revoked session can read chats';
  end if;
  begin
    insert into public.chats (user_id, title)
    values ('33333333-3333-3333-3333-333333333333', 'revoked write');
    raise exception 'revoked session can write chats';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.reserve_ai_request(gen_random_uuid(), 'chat', 10, 100, 100000);
    raise exception 'revoked session can reserve AI quota';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.register_session(
      '33333333-3333-3333-3333-333333333333',
      'a9999999-9999-4999-8999-999999999999', 'spoofed');
    raise exception 'authenticated role can call register_session';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.session_registry;
    raise exception 'authenticated role can read session_registry';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('test.session_id', 'a3333333-3333-4333-8333-333333333333', false);
do $$ begin
  if not public.session_is_active() then
    raise exception 'active session reported inactive';
  end if;
  if not exists (select 1 from public.chats) then
    raise exception 'active session cannot read own chats';
  end if;
end $$;
-- Unregistered session (never went through the Netlify function):
-- denied by RLS even with a valid JWT for the right user.
select set_config('test.session_id', 'a8888888-8888-4888-8888-888888888888', false);
do $$ begin
  if public.session_is_active() then
    raise exception 'unregistered session reported active';
  end if;
  if exists (select 1 from public.chats) then
    raise exception 'unregistered session can read chats';
  end if;
end $$;
reset role;

-- Logout releases the slot; a new session can then register.
-- Idle expiry frees a slot too, and the idle-expired session may
-- return only if a slot is free. Absolute expiry forces re-login.
set role service_role;
do $$
declare
  r record;
  u uuid := '33333333-3333-3333-3333-333333333333';
  s1 uuid := 'a1111111-1111-4111-8111-111111111111';
  s3 uuid := 'a3333333-3333-4333-8333-333333333333';
  s4 uuid := 'a4444444-4444-4444-8444-444444444444';
  s5 uuid := 'a5555555-5555-4555-8555-555555555555';
begin
  select * into r from public.release_session(u, s3);
  if r.status <> 'released' then
    raise exception 'release failed: %', r;
  end if;
  select * into r from public.register_session(u, s3, 'Firefox on Linux');
  if r.status <> 'released' then
    raise exception 'released session resurrected: %', r;
  end if;
  select * into r from public.register_session(u, s4, 'Edge on Windows');
  if r.status <> 'active' or r.active_count <> 2 then
    raise exception 'new session after logout not admitted: %', r;
  end if;
end $$;
reset role;
-- Age s1 past the 7-day idle window (owner write, test only).
update public.session_registry
   set last_seen_at = now() - interval '8 days'
 where user_id = '33333333-3333-3333-3333-333333333333'
   and session_id = 'a1111111-1111-4111-8111-111111111111';
set role service_role;
do $$
declare
  r record;
  u uuid := '33333333-3333-3333-3333-333333333333';
  s1 uuid := 'a1111111-1111-4111-8111-111111111111';
  s5 uuid := 'a5555555-5555-4555-8555-555555555555';
begin
  select * into r from public.register_session(u, s5, 'Chrome on Android');
  if r.status <> 'active' or r.active_count <> 2 then
    raise exception 'idle-expired slot was not reusable: %', r;
  end if;
  select * into r from public.register_session(u, s1, 'Chrome on Windows');
  if r.status <> 'blocked' then
    raise exception 'idle-expired session jumped the queue: %', r;
  end if;
  -- Revoke-all-others also revokes the blocked pending session.
  select * into r from public.revoke_session(u, s5, null, true);
  if r.status <> 'active' or r.revoked_count < 2 or r.active_count <> 1 then
    raise exception 'revoke-all-others failed: %', r;
  end if;
  select * into r from public.heartbeat_session(u, s1);
  if r.status <> 'revoked' then
    raise exception 'blocked other survived revoke-all: %', r;
  end if;
end $$;
reset role;
-- Age s5 past its absolute expiry: heartbeat and register both
-- refuse, even though a slot is free.
update public.session_registry
   set expires_at = now() - interval '1 minute'
 where user_id = '33333333-3333-3333-3333-333333333333'
   and session_id = 'a5555555-5555-4555-8555-555555555555';
set role service_role;
do $$
declare
  r record;
  u uuid := '33333333-3333-3333-3333-333333333333';
  s5 uuid := 'a5555555-5555-4555-8555-555555555555';
begin
  select * into r from public.register_session(u, s5, 'Chrome on Android');
  if r.status <> 'expired' or r.code <> 'session_expired' then
    raise exception 'absolute expiry not enforced: %', r;
  end if;
end $$;
reset role;

-- Anonymous role: no session RPCs, no registry access.
do $$
declare fn text;
begin
  foreach fn in array array[
    'register_session', 'heartbeat_session', 'list_sessions',
    'release_session', 'revoke_session', 'session_is_active']
  loop
    if exists (select 1 from information_schema.routine_privileges
      where routine_schema = 'public' and routine_name = fn
        and grantee in ('anon', 'PUBLIC') and privilege_type = 'EXECUTE')
    then raise exception 'anon/public can execute %', fn; end if;
  end loop;
  foreach fn in array array[
    'register_session', 'heartbeat_session', 'list_sessions',
    'release_session', 'revoke_session']
  loop
    if exists (select 1 from information_schema.routine_privileges
      where routine_schema = 'public' and routine_name = fn
        and grantee = 'authenticated' and privilege_type = 'EXECUTE')
    then raise exception 'authenticated can execute %', fn; end if;
  end loop;
end $$;

select 'Session limit checks passed' as result;
