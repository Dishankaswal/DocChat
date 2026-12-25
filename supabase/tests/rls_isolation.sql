-- Two-user + anonymous isolation checks. Any failed assertion raises
-- and fails CI. Run after bootstrap, setup SQL and all migrations.
\set ON_ERROR_STOP on
insert into auth.users values
  ('11111111-1111-1111-1111-111111111111'),
  ('22222222-2222-2222-2222-222222222222') on conflict do nothing;
-- Seed as owner (bypasses RLS as superuser in CI container).
insert into public.file_uploads (id,user_id,file_name,file_type,file_size,extracted_info)
values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','11111111-1111-1111-1111-111111111111','a.txt','text/plain',1,'secret A')
on conflict (id) do nothing;
insert into public.chats (id,user_id,title)
values ('cccccccc-cccc-cccc-cccc-cccccccccccc','11111111-1111-1111-1111-111111111111','A chat')
on conflict (id) do nothing;
insert into storage.objects (bucket_id,name)
select 'documents','11111111-1111-1111-1111-111111111111/a.txt'
where not exists (select 1 from storage.objects where name like '11111111%');

-- Active registry sessions for A and B: the restrictive
-- active-session policies must not break legitimate access.
insert into public.session_registry (user_id, session_id, status, device_label)
values
  ('11111111-1111-1111-1111-111111111111','a1111111-1111-4111-8111-111111111111','active','CI A'),
  ('22222222-2222-2222-2222-222222222222','a2222222-2222-4222-8222-222222222222','active','CI B')
on conflict (user_id, session_id) do update
  set status='active', last_seen_at=now(), expires_at=now() + interval '90 days';

-- User B must see none of user A's rows.
set role authenticated;
select set_config('test.uid','22222222-2222-2222-2222-222222222222',false);
select set_config('test.session_id','a2222222-2222-4222-8222-222222222222',false);
do $$ begin
  if exists (select 1 from public.file_uploads) then raise exception 'B sees A files'; end if;
  if exists (select 1 from public.chats) then raise exception 'B sees A chats'; end if;
  if exists (select 1 from public.chat_messages) then raise exception 'B sees A messages'; end if;
  if exists (select 1 from public.document_chunks) then raise exception 'B sees A chunks'; end if;
  if exists (select 1 from public.ai_usage) then raise exception 'B sees A usage'; end if;
  if exists (select 1 from storage.objects) then raise exception 'B sees A objects'; end if;
end $$;
-- Quota: limit 2, third request denied; B cannot insert usage directly.
select (reserve_ai_request(gen_random_uuid(),'chat',10,2,100000)).allowed;
select (reserve_ai_request(gen_random_uuid(),'chat',10,2,100000)).allowed;
do $$ declare ok boolean; begin
  select (reserve_ai_request(gen_random_uuid(),'chat',10,2,100000)).allowed into ok;
  if ok then raise exception 'quota did not deny third request'; end if;
  begin
    insert into public.ai_usage (user_id, request_id, action) values
      ('22222222-2222-2222-2222-222222222222', gen_random_uuid(), 'chat');
    raise exception 'direct ai_usage insert allowed';
  exception when insufficient_privilege or check_violation then null;
  end;
end $$;
reset role;
-- Anonymous role: no RPC execute.
do $$ declare fn text; begin
  foreach fn in array array['replace_chat_messages','match_document_chunks','reserve_ai_request','record_ai_usage','blank_document_citations','register_session','heartbeat_session','list_sessions','release_session','revoke_session','session_is_active']
  loop
    if exists (select 1 from information_schema.routine_privileges
      where routine_schema='public' and routine_name=fn and grantee='anon' and privilege_type='EXECUTE')
    then raise exception 'anon can execute %', fn; end if;
  end loop;
end $$;
select 'RLS isolation checks passed' as result;
