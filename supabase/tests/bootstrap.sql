-- Minimal Supabase stand-ins so migrations run on plain Postgres+pgvector in CI.
create extension if not exists pgcrypto;
create schema if not exists extensions;
create extension if not exists vector with schema extensions;
create schema if not exists auth;
create schema if not exists storage;
create table if not exists auth.users (id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable as
$$ select nullif(current_setting('test.uid', true), '')::uuid $$;
-- Stand-in for the hosted auth.jwt(): session_is_active() reads the
-- session_id claim, which tests set via test.session_id.
create or replace function auth.jwt() returns jsonb language sql stable as
$$ select case
     when nullif(current_setting('test.session_id', true), '') is null
       then '{}'::jsonb
     else jsonb_build_object(
       'sub', current_setting('test.uid', true),
       'session_id', current_setting('test.session_id', true))
   end $$;
create table if not exists storage.buckets (
  id text primary key, name text, public boolean,
  file_size_limit bigint, allowed_mime_types text[]);
create table if not exists storage.objects (
  id uuid default gen_random_uuid() primary key,
  bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security;
create or replace function storage.foldername(name text) returns text[]
language sql immutable as $$ select string_to_array(name, '/') $$;
do $$ begin
  if not exists (select from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists (select from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end $$;
-- extensions usage lets client roles name extensions.vector when
-- calling match_document_chunks, as on hosted Supabase.
grant usage on schema public, auth, storage, extensions
  to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant select, insert, update, delete on storage.objects to anon, authenticated;
grant select on storage.buckets to anon, authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
