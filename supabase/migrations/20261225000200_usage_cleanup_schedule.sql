-- Scheduled, idempotent 90-day AI usage cleanup for ALL users.
-- Previously the purge only ran for the calling user inside
-- reserve_ai_request, so inactive users' rows were never removed.
-- This adds a service-role-only purge function and, when pg_cron is
-- available (Supabase: enable the pg_cron extension in the dashboard
-- under Database > Extensions, then re-run this migration or the
-- schedule block below), a daily schedule. Safe to re-run: the
-- function is create-or-replace and any existing job of the same
-- name is unscheduled before scheduling.

create or replace function public.purge_ai_usage_90d()
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  removed bigint;
begin
  delete from public.ai_usage
   where created_at < now() - interval '90 days';
  get diagnostics removed = row_count;
  return removed;
end;
$$;

revoke all on function public.purge_ai_usage_90d() from public, anon, authenticated;
grant execute on function public.purge_ai_usage_90d() to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'docchat-purge-ai-usage-90d') then
      perform cron.unschedule('docchat-purge-ai-usage-90d');
    end if;
    perform cron.schedule(
      'docchat-purge-ai-usage-90d',
      '17 3 * * *',
      'select public.purge_ai_usage_90d()'
    );
  else
    raise notice 'pg_cron not enabled: enable it in the Supabase dashboard (Database > Extensions) and re-run this migration to schedule daily 90-day ai_usage cleanup. The purge function is installed either way.';
  end if;
end $$;
