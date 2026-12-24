-- Usage retention: reserve_ai_request purges the caller's ai_usage
-- rows older than 90 days. Documents and chats are kept until the
-- user deletes them or their account.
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
-- Supabase default privileges grant EXECUTE on new public functions
-- to anon as well, and revoking from public does not remove that
-- explicit grant, so revoke from anon by name too. Only signed-in
-- users may call this RPC.
revoke all on function public.reserve_ai_request(uuid, text, integer, integer, integer) from public;
revoke execute on function public.reserve_ai_request(uuid, text, integer, integer, integer) from anon;
revoke execute on function public.reserve_ai_request(uuid, text, integer, integer, integer) from public;
grant execute on function
  public.reserve_ai_request(uuid, text, integer, integer, integer)
  to authenticated;

