-- Server-side limit of 2 active sessions per user.
--
-- Why a registry table instead of reading auth.sessions:
--   * Every Supabase access token carries a `session_id` claim (a UUID
--     matching auth.sessions.id), and a refresh-token rotation keeps
--     the same session_id, so one sign-in on one browser/device is
--     exactly one registry row. Reloads and token refreshes reuse the
--     row and never consume a second slot.
--   * PostgREST does not expose the auth schema, so the secret /
--     service-role key cannot query auth.sessions through the Data
--     API. This public registry is the enforceable mirror.
--   * There is no Auth Admin API to delete one session by id
--     (auth.admin.signOut takes a user JWT plus a scope), and an
--     already-issued access token stays valid for PostgREST until it
--     expires even after sign-out. Marking a row revoked here plus
--     the restrictive RLS policies below is what denies a revoked
--     session immediately, instead of at JWT expiry.
--
-- Rules (grep SESSION_LIMIT to find every copy of these constants):
--   SESSION_LIMIT max active sessions per user: 2
--   SESSION_LIMIT idle expiry: an active row with no heartbeat for
--     7 days stops counting and is marked expired. The same session
--     may re-register afterwards if a slot is free.
--   SESSION_LIMIT absolute expiry: 90 days after first registration
--     the session must sign in again (new session_id); heartbeat and
--     idle re-registration never extend expires_at.
--   SESSION_LIMIT blocked rows: a session refused by the limit keeps
--     a blocked row so the device-limit screen can list the active
--     sessions and revoke one. Blocked rows stop being listed after
--     1 day without a retry.
--   SESSION_LIMIT tombstones: revoked / released / expired rows are
--     kept 180 days so a replayed token cannot resurrect a session
--     that was signed out or revoked, then purged opportunistically.
--   No IP address is stored or used. Device label is display text
--     only (derived server-side from the user agent) and is never an
--     identity or a security decision.
--
-- Idempotent; safe to re-run. Run after setup-database.sql,
-- setup-chats-table.sql and the Phase A/C migrations (the restrictive
-- policies require those tables). Export a backup first (free tier
-- has no automatic backups).

-- Plain-Postgres CI has no service_role and no auth.jwt(); hosted
-- Supabase has both, so these guards are no-ops there. The CI
-- auth.jwt() stand-in reads the test.session_id setting the RLS
-- tests set, mirroring how bootstrap.sql fakes auth.uid().
do $$
begin
  if not exists (select from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
  if not exists (
    select from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'auth' and p.proname = 'jwt'
  ) then
    create function auth.jwt() returns jsonb
    language sql stable as $fn$
      select case
        when nullif(current_setting('test.session_id', true), '') is null
          then '{}'::jsonb
        else jsonb_build_object(
          'sub', current_setting('test.uid', true),
          'session_id', current_setting('test.session_id', true))
      end
    $fn$;
  end if;
end $$;

-- ------------------------------------------------------------------
-- Registry. `id` is an opaque handle shown to the user for revoke
-- actions; the session_id of other devices is never returned to a
-- client. No client role gets any direct table privilege: all access
-- goes through the security-definer functions below, and RLS is on
-- with no policies as a second deny-by-default layer.
-- ------------------------------------------------------------------
create table if not exists public.session_registry (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  session_id uuid not null,
  status text not null default 'blocked'
    check (status in ('active', 'blocked', 'revoked', 'released', 'expired')),
  device_label text not null default 'Unknown device'
    check (char_length(device_label) <= 80),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '90 days',
  status_changed_at timestamptz not null default now(),
  revoked_by_session_id uuid,
  unique (user_id, session_id)
);
create index if not exists idx_session_registry_user_status
  on public.session_registry (user_id, status, last_seen_at desc);

alter table public.session_registry enable row level security;
revoke all on table public.session_registry from public, anon, authenticated;
grant usage on schema public to service_role;
grant all on table public.session_registry to service_role;

-- ------------------------------------------------------------------
-- Internal helpers. Execute is revoked from every client role; they
-- are only reachable from the security-definer functions below,
-- which run as the function owner.
-- ------------------------------------------------------------------
create or replace function public.session_registry_lock(p_user_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  -- Serialises register / revoke / release per user so two devices
  -- racing for the last slot cannot both be admitted. Transaction
  -- scoped: released automatically at commit or rollback.
  select pg_advisory_xact_lock(hashtext('session_registry:' || p_user_id::text))
$$;

create or replace function public.session_registry_expire_stale(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  -- SESSION_LIMIT idle (7 days) and absolute (expires_at) expiry.
  update public.session_registry
     set status = 'expired', status_changed_at = now()
   where user_id = p_user_id
     and status = 'active'
     and (last_seen_at < now() - interval '7 days' or expires_at <= now());
  -- Blocked rows that never retried stop being listed.
  update public.session_registry
     set status = 'expired', status_changed_at = now()
   where user_id = p_user_id
     and status = 'blocked'
     and (last_seen_at < now() - interval '1 day' or expires_at <= now());
  -- Tombstone purge.
  delete from public.session_registry
   where user_id = p_user_id
     and status in ('revoked', 'released', 'expired')
     and status_changed_at < now() - interval '180 days';
end;
$$;

create or replace function public.session_registry_active_count(p_user_id uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::integer
  from public.session_registry
  where user_id = p_user_id
    and status = 'active'
    and last_seen_at >= now() - interval '7 days'
    and expires_at > now()
$$;

-- UI data for the device-limit and settings screens. Handles and
-- labels only: never session_id, never any token.
create or replace function public.session_registry_list(
  p_user_id uuid,
  p_current_session_id uuid
)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'handle', id,
        'deviceLabel', device_label,
        'status', status,
        'isCurrent', session_id = p_current_session_id,
        'createdAt', created_at,
        'lastSeenAt', last_seen_at,
        'expiresAt', expires_at
      )
      order by (session_id = p_current_session_id) desc, last_seen_at desc
    ),
    '[]'::jsonb
  )
  from public.session_registry
  where user_id = p_user_id
    and status in ('active', 'blocked')
    and expires_at > now()
    and (status = 'blocked' or last_seen_at >= now() - interval '7 days')
$$;

revoke all on function public.session_registry_lock(uuid)
  from public, anon, authenticated;
revoke all on function public.session_registry_expire_stale(uuid)
  from public, anon, authenticated;
revoke all on function public.session_registry_active_count(uuid)
  from public, anon, authenticated;
revoke all on function public.session_registry_list(uuid, uuid)
  from public, anon, authenticated;

-- ------------------------------------------------------------------
-- The check used by RLS policies and by the Gemini / delete-account
-- functions. Identity comes only from the verified JWT claims
-- (auth.uid() and the session_id claim); there are no parameters a
-- caller could use to ask about someone else's session. Pure read:
-- no writes, so it is safe inside RLS policy expressions. The
-- (select ...) wrapper in each policy lets Postgres evaluate it
-- once per query instead of once per row.
-- ------------------------------------------------------------------
create or replace function public.session_is_active()
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  sid_text text := auth.jwt() ->> 'session_id';
  sid uuid;
begin
  if uid is null or sid_text is null then
    return false;
  end if;
  begin
    sid := sid_text::uuid;
  exception when invalid_text_representation then
    return false;
  end;
  return exists (
    select 1
    from public.session_registry
    where user_id = uid
      and session_id = sid
      and status = 'active'
      and last_seen_at >= now() - interval '7 days'
      and expires_at > now()
  );
end;
$$;
revoke all on function public.session_is_active() from public;
revoke execute on function public.session_is_active() from anon;
revoke execute on function public.session_is_active() from public;
grant execute on function public.session_is_active()
  to authenticated, service_role;

-- ------------------------------------------------------------------
-- Service-role-only mutations. These are called by the Netlify
-- session function with the secret key after it has verified the
-- caller's token with auth.getUser() (which checks the session
-- still exists on the Auth server) and cross-checked the decoded
-- claims. Granting them to `authenticated` instead would let a
-- stolen access token revoke other devices without the password
-- re-authentication the Netlify function requires, so they stay
-- service-role-only.
-- ------------------------------------------------------------------
create or replace function public.register_session(
  p_user_id uuid,
  p_session_id uuid,
  p_device_label text
)
returns table (
  status text,
  code text,
  sessions jsonb,
  max_sessions integer,
  active_count integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  existing public.session_registry%rowtype;
  label text := left(
    coalesce(nullif(btrim(p_device_label), ''), 'Unknown device'), 80);
  active_now integer;
begin
  if p_user_id is null or p_session_id is null then
    raise exception 'missing session identity' using errcode = '42501';
  end if;
  perform public.session_registry_lock(p_user_id);
  perform public.session_registry_expire_stale(p_user_id);

  select * into existing
  from public.session_registry
  where user_id = p_user_id and session_id = p_session_id
  for update;

  if found and existing.status = 'active' then
    -- Same sign-in again: reload, token refresh, second tab. This is
    -- a heartbeat, never a second slot.
    update public.session_registry
       set last_seen_at = now(), device_label = label
     where id = existing.id;
    return query select
      'active'::text, 'ok'::text,
      public.session_registry_list(p_user_id, p_session_id),
      2, public.session_registry_active_count(p_user_id);
    return;
  end if;

  if found and existing.status in ('revoked', 'released') then
    -- Tombstone: a signed-out or revoked session cannot resurrect
    -- itself by registering again. It must sign in fresh, which
    -- mints a new session_id.
    return query select
      existing.status, 'session_' || existing.status,
      public.session_registry_list(p_user_id, p_session_id),
      2, public.session_registry_active_count(p_user_id);
    return;
  end if;

  if found and existing.expires_at <= now() then
    -- SESSION_LIMIT absolute expiry reached.
    update public.session_registry
       set status = 'expired', status_changed_at = now()
     where id = existing.id;
    return query select
      'expired'::text, 'session_expired'::text,
      public.session_registry_list(p_user_id, p_session_id),
      2, public.session_registry_active_count(p_user_id);
    return;
  end if;

  -- New session, a blocked session retrying, or an idle-expired
  -- session returning. Claim a slot atomically under the lock.
  active_now := public.session_registry_active_count(p_user_id);
  if active_now < 2 then
    insert into public.session_registry
      (user_id, session_id, status, device_label)
    values (p_user_id, p_session_id, 'active', label)
    on conflict (user_id, session_id) do update
       set status = 'active',
           device_label = excluded.device_label,
           last_seen_at = now(),
           status_changed_at = now(),
           revoked_by_session_id = null;
    -- expires_at is intentionally not reset on conflict: idle
    -- re-registration does not extend the absolute cap.
    return query select
      'active'::text, 'ok'::text,
      public.session_registry_list(p_user_id, p_session_id),
      2, public.session_registry_active_count(p_user_id);
  else
    insert into public.session_registry
      (user_id, session_id, status, device_label)
    values (p_user_id, p_session_id, 'blocked', label)
    on conflict (user_id, session_id) do update
       set status = 'blocked',
           device_label = excluded.device_label,
           last_seen_at = now(),
           status_changed_at = now();
    return query select
      'blocked'::text, 'device_limit'::text,
      public.session_registry_list(p_user_id, p_session_id),
      2, public.session_registry_active_count(p_user_id);
  end if;
end;
$$;

-- Heartbeat only refreshes an already-active session. It never
-- claims a slot: a blocked session claims through register_session
-- (device-limit screen retry), and a revoked session learns here
-- that it must sign out.
create or replace function public.heartbeat_session(
  p_user_id uuid,
  p_session_id uuid
)
returns table (status text, code text, sessions jsonb)
language plpgsql
security definer
set search_path = public
as $$
declare
  existing public.session_registry%rowtype;
begin
  if p_user_id is null or p_session_id is null then
    raise exception 'missing session identity' using errcode = '42501';
  end if;
  perform public.session_registry_lock(p_user_id);
  perform public.session_registry_expire_stale(p_user_id);

  select * into existing
  from public.session_registry
  where user_id = p_user_id and session_id = p_session_id
  for update;

  if not found then
    return query select
      'unregistered'::text, 'session_unregistered'::text,
      public.session_registry_list(p_user_id, p_session_id);
    return;
  end if;

  if existing.status = 'active' then
    update public.session_registry
       set last_seen_at = now()
     where id = existing.id;
    return query select
      'active'::text, 'ok'::text,
      public.session_registry_list(p_user_id, p_session_id);
    return;
  end if;

  return query select
    existing.status,
    case existing.status
      when 'blocked' then 'device_limit'
      else 'session_' || existing.status
    end,
    public.session_registry_list(p_user_id, p_session_id);
end;
$$;

create or replace function public.list_sessions(
  p_user_id uuid,
  p_session_id uuid
)
returns table (
  status text,
  code text,
  sessions jsonb,
  max_sessions integer,
  active_count integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  existing_status text;
begin
  if p_user_id is null or p_session_id is null then
    raise exception 'missing session identity' using errcode = '42501';
  end if;
  perform public.session_registry_lock(p_user_id);
  perform public.session_registry_expire_stale(p_user_id);
  select r.status into existing_status
  from public.session_registry r
  where r.user_id = p_user_id and r.session_id = p_session_id;
  return query select
    coalesce(existing_status, 'unregistered'),
    case coalesce(existing_status, 'unregistered')
      when 'active' then 'ok'
      when 'blocked' then 'device_limit'
      when 'unregistered' then 'session_unregistered'
      else 'session_' || existing_status
    end,
    public.session_registry_list(p_user_id, p_session_id),
    2, public.session_registry_active_count(p_user_id);
end;
$$;

-- Logout of this session only. Idempotent, and a revoked row stays
-- revoked (release never downgrades a tombstone).
create or replace function public.release_session(
  p_user_id uuid,
  p_session_id uuid
)
returns table (status text, code text)
language plpgsql
security definer
set search_path = public
as $$
declare
  existing_status text;
begin
  if p_user_id is null or p_session_id is null then
    raise exception 'missing session identity' using errcode = '42501';
  end if;
  perform public.session_registry_lock(p_user_id);
  update public.session_registry r
     set status = 'released', status_changed_at = now()
   where r.user_id = p_user_id
     and r.session_id = p_session_id
     and r.status in ('active', 'blocked');
  select r.status into existing_status
  from public.session_registry r
  where r.user_id = p_user_id and r.session_id = p_session_id;
  return query select
    coalesce(existing_status, 'unregistered'),
    case coalesce(existing_status, 'unregistered')
      when 'released' then 'ok'
      when 'unregistered' then 'session_unregistered'
      else 'session_' || existing_status
    end;
end;
$$;

-- Revoke one other session by opaque handle, or every other
-- session. The caller must itself be registered (active, or blocked
-- and claiming the freed slot). Revoke and claim happen in this one
-- transaction under the per-user lock, so no third device can take
-- the freed slot in between. Password re-authentication is enforced
-- by the Netlify caller; this function is service-role-only so that
-- gate cannot be bypassed through PostgREST.
create or replace function public.revoke_session(
  p_user_id uuid,
  p_caller_session_id uuid,
  p_target_handle uuid default null,
  p_revoke_all_others boolean default false
)
returns table (
  status text,
  code text,
  sessions jsonb,
  revoked_count integer,
  active_count integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  caller public.session_registry%rowtype;
  revoked_now integer := 0;
begin
  if p_user_id is null or p_caller_session_id is null then
    raise exception 'missing session identity' using errcode = '42501';
  end if;
  if not p_revoke_all_others and p_target_handle is null then
    raise exception 'missing revoke target' using errcode = '22023';
  end if;
  perform public.session_registry_lock(p_user_id);
  perform public.session_registry_expire_stale(p_user_id);

  select * into caller
  from public.session_registry
  where user_id = p_user_id and session_id = p_caller_session_id
  for update;
  if not found or caller.status not in ('active', 'blocked')
     or caller.expires_at <= now() then
    return query select
      coalesce(caller.status, 'unregistered'),
      'caller_not_registered'::text,
      public.session_registry_list(p_user_id, p_caller_session_id),
      0, public.session_registry_active_count(p_user_id);
    return;
  end if;

  if p_revoke_all_others then
    -- Blocked others are revoked too: otherwise a pending third
    -- device polling register_session would claim a freed slot.
    update public.session_registry r
       set status = 'revoked',
           status_changed_at = now(),
           revoked_by_session_id = p_caller_session_id
     where r.user_id = p_user_id
       and r.session_id <> p_caller_session_id
       and r.status in ('active', 'blocked');
    get diagnostics revoked_now = row_count;
  else
    update public.session_registry r
       set status = 'revoked',
           status_changed_at = now(),
           revoked_by_session_id = p_caller_session_id
     where r.user_id = p_user_id
       and r.id = p_target_handle
       and r.session_id <> p_caller_session_id
       and r.status in ('active', 'blocked');
    get diagnostics revoked_now = row_count;
    if revoked_now = 0 then
      return query select
        caller.status, 'target_not_found'::text,
        public.session_registry_list(p_user_id, p_caller_session_id),
        0, public.session_registry_active_count(p_user_id);
      return;
    end if;
  end if;

  -- A blocked caller claims a freed slot in the same transaction.
  if caller.status = 'blocked'
     and public.session_registry_active_count(p_user_id) < 2 then
    update public.session_registry
       set status = 'active',
           last_seen_at = now(),
           status_changed_at = now()
     where id = caller.id;
    caller.status := 'active';
  end if;

  return query select
    caller.status,
    case when caller.status = 'active' then 'ok' else 'device_limit' end,
    public.session_registry_list(p_user_id, p_caller_session_id),
    revoked_now, public.session_registry_active_count(p_user_id);
end;
$$;

revoke all on function public.register_session(uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.register_session(uuid, uuid, text)
  to service_role;
revoke all on function public.heartbeat_session(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.heartbeat_session(uuid, uuid)
  to service_role;
revoke all on function public.list_sessions(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.list_sessions(uuid, uuid)
  to service_role;
revoke all on function public.release_session(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.release_session(uuid, uuid)
  to service_role;
revoke all on function public.revoke_session(uuid, uuid, uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.revoke_session(uuid, uuid, uuid, boolean)
  to service_role;

-- ------------------------------------------------------------------
-- Restrictive RLS: an authenticated JWT whose session is not an
-- active registry row (third device, revoked, released, expired,
-- or never registered) can read and write nothing, even though the
-- access token itself is still valid. Restrictive policies AND with
-- the existing permissive ownership policies. Service-role access
-- (account deletion cleanup) bypasses RLS and is unaffected.
-- Every future user-data table must get this policy too.
-- ------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'file_uploads', 'chats', 'chat_messages',
    'chat_files', 'document_chunks', 'ai_usage'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'drop policy if exists "Active session required" on public.%I', t);
    execute format(
      'create policy "Active session required" on public.%I '
      'as restrictive for all to authenticated '
      'using ((select public.session_is_active())) '
      'with check ((select public.session_is_active()))', t);
  end loop;
end $$;

drop policy if exists "Active session required" on storage.objects;
create policy "Active session required" on storage.objects
  as restrictive for all to authenticated
  using (bucket_id <> 'documents' or (select public.session_is_active()))
  with check (bucket_id <> 'documents' or (select public.session_is_active()));

-- ------------------------------------------------------------------
-- reserve_ai_request is security definer, so RLS does not cover it.
-- Redefine the 20261224000200 version with a session check at the
-- top, so a revoked session cannot burn AI quota by calling the RPC
-- directly. (replace_chat_messages, blank_document_citations and
-- match_document_chunks are security invoker: the restrictive
-- policies above already cover them. record_ai_usage stays
-- unchecked so usage accounting for a request that was authorised
-- before revocation still completes; it only writes the caller's
-- own reserved row.)
-- ------------------------------------------------------------------
create or replace function public.reserve_ai_request(
  p_request_id uuid,
  p_action text,
  p_estimated_tokens integer,
  p_daily_request_limit integer,
  p_daily_token_limit integer
)
returns table (allowed boolean, retry_after_seconds integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  requests_today integer;
  tokens_today bigint;
  next_midnight timestamptz;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if not public.session_is_active() then
    raise exception 'session not active' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai_usage:' || uid::text));
  -- Retention: usage rows older than 90 days are purged opportunistically.
  delete from public.ai_usage
   where user_id = uid and created_at < now() - interval '90 days';

  select count(*),
         coalesce(sum(greatest(
           estimated_tokens,
           coalesce(input_tokens, 0) + coalesce(output_tokens, 0)
         )), 0)
    into requests_today, tokens_today
  from public.ai_usage
  where user_id = uid
    and created_at >= date_trunc('day', now() at time zone 'utc')
                      at time zone 'utc';

  if requests_today >= greatest(1, p_daily_request_limit)
     or tokens_today + greatest(0, p_estimated_tokens)
        > greatest(1, p_daily_token_limit) then
    next_midnight :=
      (date_trunc('day', now() at time zone 'utc') + interval '1 day')
      at time zone 'utc';
    return query select false,
      greatest(1, ceil(extract(epoch from next_midnight - now()))::integer);
    return;
  end if;

  insert into public.ai_usage (request_id, user_id, action, estimated_tokens)
  values (p_request_id, uid, left(p_action, 40),
          greatest(0, p_estimated_tokens))
  on conflict (request_id) do nothing;

  return query select true, 0;
end;
$$;
revoke all on function public.reserve_ai_request(uuid, text, integer, integer, integer) from public;
revoke execute on function public.reserve_ai_request(uuid, text, integer, integer, integer) from anon;
revoke execute on function public.reserve_ai_request(uuid, text, integer, integer, integer) from public;
grant execute on function
  public.reserve_ai_request(uuid, text, integer, integer, integer)
  to authenticated;
