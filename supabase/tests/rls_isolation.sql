-- Two-user + anonymous isolation checks. Any failed assertion raises
-- and fails CI. Run after bootstrap, setup SQL and all migrations.
--
-- Coverage: both users are seeded across every protected table
-- (file_uploads, chats, chat_messages, chat_files, document_chunks,
-- ai_usage, storage.objects, session_registry) and each user is run
-- through the same matrix against the other user's rows: read,
-- insert, update, delete and ownership reassignment (changing
-- user_id, or the owning chat/file of a child row, to the other
-- user). Positive controls prove each user can still do all of that
-- to their own scratch rows, so a deny-everything regression also
-- fails. RPCs are exercised cross-user too: match_document_chunks
-- (with real 768-dimension embeddings, at a -1 similarity threshold
-- so only ownership filtering can explain an empty result),
-- replace_chat_messages, blank_document_citations, reserve_ai_request
-- / record_ai_usage (including the quota limit), the service-role
-- session RPCs and internal registry helpers (must be uncallable by
-- authenticated and anon), and session_is_active with the other
-- user's session_id. An unregistered session and the anon role get
-- the same read/write matrix.
--
-- Mutation checks: supabase/tests/mutation_checks.sh applies each
-- deliberate weakening in supabase/tests/mutations/ inside a
-- transaction and asserts this file FAILS under it with the named
-- expected security assertion (not an unrelated SQL error), then
-- rolls back. The scenarios are: (1) file_uploads select policy
-- weakened to true, (2) chats update policy weakened to true
-- (cross-user update / ownership reassignment), (3) chat_files
-- insert checking only the chat, not the file, (4) document_chunks
-- insert checking only user_id, not file ownership, (5)
-- storage.objects select checking only the bucket, not the owner
-- folder, (6) session_registry readable by authenticated, (7)
-- match_document_chunks as security definer with no ownership
-- filter, (8) the restrictive active-session policy dropped from
-- chats, (9) anon granted execute on reserve_ai_request, (10) RLS
-- disabled on chat_messages and document_chunks, (11) chat_files
-- and document_chunks insert policies allow anything, (12)
-- chat_messages delete policy open to everyone, (13)
-- storage.objects insert policy allows any folder, (14) anon
-- granted execute on replace_chat_messages, (15) document_chunks
-- insert policy alone allows anything, (16) RLS disabled on
-- document_chunks alone. Scenarios 1 and 10-14 reproduce the six
-- deliberate breakages from the 24 December 2026 external review;
-- 15 and 16 isolate the document_chunks half of the combined
-- breakages so each half is proven independently. (17) avatars
-- select policy checking only the bucket, not the owner folder.
-- Both storage buckets (documents originals and avatars profile
-- pictures) run the same owner-folder matrix.
--
-- Repeatable: seeding first deletes every row owned by the two test
-- users, so running this file twice in a row gives the same result.
\set ON_ERROR_STOP on

-- ------------------------------------------------------------------
-- Seed both users across all protected tables (as the CI superuser,
-- which bypasses RLS). User A = 1111..., user B = 2222....
-- ------------------------------------------------------------------
insert into auth.users values
  ('11111111-1111-1111-1111-111111111111'),
  ('22222222-2222-2222-2222-222222222222') on conflict do nothing;

delete from public.chat_files
 where chat_id in (select id from public.chats
                    where user_id in ('11111111-1111-1111-1111-111111111111',
                                      '22222222-2222-2222-2222-222222222222'))
    or file_id in (select id from public.file_uploads
                    where user_id in ('11111111-1111-1111-1111-111111111111',
                                      '22222222-2222-2222-2222-222222222222'));
delete from public.chat_messages
 where chat_id in (select id from public.chats
                    where user_id in ('11111111-1111-1111-1111-111111111111',
                                      '22222222-2222-2222-2222-222222222222'));
delete from public.document_chunks
 where user_id in ('11111111-1111-1111-1111-111111111111',
                   '22222222-2222-2222-2222-222222222222');
delete from public.ai_usage
 where user_id in ('11111111-1111-1111-1111-111111111111',
                   '22222222-2222-2222-2222-222222222222');
delete from public.chats
 where user_id in ('11111111-1111-1111-1111-111111111111',
                   '22222222-2222-2222-2222-222222222222');
delete from public.file_uploads
 where user_id in ('11111111-1111-1111-1111-111111111111',
                   '22222222-2222-2222-2222-222222222222');
delete from storage.objects
 where bucket_id in ('documents', 'avatars')
   and (name like '11111111-1111-1111-1111-111111111111/%'
     or name like '22222222-2222-2222-2222-222222222222/%');
delete from public.session_registry
 where user_id in ('11111111-1111-1111-1111-111111111111',
                   '22222222-2222-2222-2222-222222222222');

insert into public.file_uploads
  (id, user_id, file_name, file_type, file_size, extracted_info,
   storage_path, extraction_method, token_estimate)
values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   '11111111-1111-1111-1111-111111111111', 'a.txt', 'text/plain', 1,
   'secret A', '11111111-1111-1111-1111-111111111111/a.txt',
   'verbatim', 2),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
   '22222222-2222-2222-2222-222222222222', 'b.txt', 'text/plain', 1,
   'secret B', '22222222-2222-2222-2222-222222222222/b.txt',
   'verbatim', 2);

insert into public.chats (id, user_id, title) values
  ('cccccccc-cccc-cccc-cccc-cccccccccccc',
   '11111111-1111-1111-1111-111111111111', 'A chat'),
  ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
   '22222222-2222-2222-2222-222222222222', 'B chat');

insert into public.chat_messages
  (id, chat_id, role, content, citations, sequence)
values
  ('a1000000-0000-4000-8000-00000000000a',
   'cccccccc-cccc-cccc-cccc-cccccccccccc', 'assistant', 'secret A message',
   '[{"documentId":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",'
   '"content":"secret A excerpt","fileName":"a.txt"}]'::jsonb, 0),
  ('b1000000-0000-4000-8000-00000000000b',
   'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', 'assistant', 'secret B message',
   '[{"documentId":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",'
   '"content":"secret B excerpt","fileName":"b.txt"}]'::jsonb, 0);

insert into public.chat_files (chat_id, file_id) values
  ('cccccccc-cccc-cccc-cccc-cccccccccccc',
   'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
   'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');

-- Orthogonal unit embeddings: A's chunk is [1,0,...], B's is
-- [0,1,0,...], so each user's query matches their own chunk with
-- similarity 1 and the other user's with similarity 0.
insert into public.document_chunks
  (id, user_id, file_id, chunk_index, content, embedding, page_number)
values
  ('a2000000-0000-4000-8000-00000000000a',
   '11111111-1111-1111-1111-111111111111',
   'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 0, 'secret A chunk',
   ('[1' || repeat(',0', 767) || ']')::extensions.vector, 1),
  ('b2000000-0000-4000-8000-00000000000b',
   '22222222-2222-2222-2222-222222222222',
   'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 0, 'secret B chunk',
   ('[0,1' || repeat(',0', 766) || ']')::extensions.vector, 1);

-- Reserved yesterday so today's quota counts start at zero; the
-- record_ai_usage checks below complete these rows.
insert into public.ai_usage
  (id, request_id, user_id, action, estimated_tokens, status, created_at)
values
  ('a3100000-0000-4000-8000-00000000000a',
   'a3000000-0000-4000-8000-00000000000a',
   '11111111-1111-1111-1111-111111111111', 'chat', 10, 'reserved',
   now() - interval '1 day'),
  ('b3100000-0000-4000-8000-00000000000b',
   'b3000000-0000-4000-8000-00000000000b',
   '22222222-2222-2222-2222-222222222222', 'chat', 10, 'reserved',
   now() - interval '1 day');

insert into storage.objects (id, bucket_id, name, owner) values
  ('a4000000-0000-4000-8000-00000000000a', 'documents',
   '11111111-1111-1111-1111-111111111111/a.txt',
   '11111111-1111-1111-1111-111111111111'),
  ('b4000000-0000-4000-8000-00000000000b', 'documents',
   '22222222-2222-2222-2222-222222222222/b.txt',
   '22222222-2222-2222-2222-222222222222'),
  ('a4100000-0000-4000-8000-00000000000a', 'avatars',
   '11111111-1111-1111-1111-111111111111/a.png',
   '11111111-1111-1111-1111-111111111111'),
  ('b4100000-0000-4000-8000-00000000000b', 'avatars',
   '22222222-2222-2222-2222-222222222222/b.png',
   '22222222-2222-2222-2222-222222222222');

-- Active registry sessions for A and B: the restrictive
-- active-session policies must not break legitimate access.
insert into public.session_registry
  (user_id, session_id, status, device_label)
values
  ('11111111-1111-1111-1111-111111111111',
   'a1111111-1111-4111-8111-111111111111', 'active', 'CI A'),
  ('22222222-2222-2222-2222-222222222222',
   'a2222222-2222-4222-8222-222222222222', 'active', 'CI B');

-- ------------------------------------------------------------------
-- Symmetric CRUD matrix: each user against the other user's seeded
-- rows, plus positive controls on their own scratch rows.
-- Cross-user update/delete must affect 0 rows (USING filters them
-- out); cross-user insert and ownership reassignment must raise
-- insufficient_privilege (WITH CHECK / revoked privilege).
-- ------------------------------------------------------------------
set role authenticated;
do $$
declare
  r record;
  n integer;
  v_caller uuid; v_other uuid; v_c_session uuid;
  v_c_file uuid; v_o_file uuid; v_c_chat uuid; v_o_chat uuid;
  v_c_msg uuid; v_o_msg uuid; v_c_chunk uuid; v_o_chunk uuid;
  v_c_req uuid; v_o_req uuid; v_s_file uuid; v_s_chat uuid;
  v_s_msg uuid; v_s_chunk uuid; v_s_obj uuid;
  emb extensions.vector :=
    ('[1' || repeat(',0', 767) || ']')::extensions.vector;
begin
  for r in
    select * from (values
      ('11111111-1111-1111-1111-111111111111'::uuid,
       '22222222-2222-2222-2222-222222222222'::uuid,
       'a1111111-1111-4111-8111-111111111111'::uuid,
       'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid,
       'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::uuid,
       'cccccccc-cccc-cccc-cccc-cccccccccccc'::uuid,
       'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee'::uuid,
       'a1000000-0000-4000-8000-00000000000a'::uuid,
       'b1000000-0000-4000-8000-00000000000b'::uuid,
       'a2000000-0000-4000-8000-00000000000a'::uuid,
       'b2000000-0000-4000-8000-00000000000b'::uuid,
       'a3000000-0000-4000-8000-00000000000a'::uuid,
       'b3000000-0000-4000-8000-00000000000b'::uuid,
       'a5000000-0000-4000-8000-00000000000a'::uuid,
       'a6000000-0000-4000-8000-00000000000a'::uuid,
       'a7000000-0000-4000-8000-00000000000a'::uuid,
       'a8000000-0000-4000-8000-00000000000a'::uuid,
       'a9000000-0000-4000-8000-00000000000a'::uuid),
      ('22222222-2222-2222-2222-222222222222'::uuid,
       '11111111-1111-1111-1111-111111111111'::uuid,
       'a2222222-2222-4222-8222-222222222222'::uuid,
       'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::uuid,
       'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid,
       'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee'::uuid,
       'cccccccc-cccc-cccc-cccc-cccccccccccc'::uuid,
       'b1000000-0000-4000-8000-00000000000b'::uuid,
       'a1000000-0000-4000-8000-00000000000a'::uuid,
       'b2000000-0000-4000-8000-00000000000b'::uuid,
       'a2000000-0000-4000-8000-00000000000a'::uuid,
       'b3000000-0000-4000-8000-00000000000b'::uuid,
       'a3000000-0000-4000-8000-00000000000a'::uuid,
       'b5000000-0000-4000-8000-00000000000b'::uuid,
       'b6000000-0000-4000-8000-00000000000b'::uuid,
       'b7000000-0000-4000-8000-00000000000b'::uuid,
       'b8000000-0000-4000-8000-00000000000b'::uuid,
       'b9000000-0000-4000-8000-00000000000b'::uuid)
    ) as t(caller, other, c_session, c_file, o_file, c_chat, o_chat,
           c_msg, o_msg, c_chunk, o_chunk, c_req, o_req,
           s_file, s_chat, s_msg, s_chunk, s_obj)
  loop
    v_caller := r.caller; v_other := r.other;
    v_c_session := r.c_session; v_c_file := r.c_file;
    v_o_file := r.o_file; v_c_chat := r.c_chat; v_o_chat := r.o_chat;
    v_c_msg := r.c_msg; v_o_msg := r.o_msg; v_c_chunk := r.c_chunk;
    v_o_chunk := r.o_chunk; v_c_req := r.c_req; v_o_req := r.o_req;
    v_s_file := r.s_file; v_s_chat := r.s_chat; v_s_msg := r.s_msg;
    v_s_chunk := r.s_chunk; v_s_obj := r.s_obj;
    perform set_config('test.uid', v_caller::text, false);
    perform set_config('test.session_id', v_c_session::text, false);

    -- Read: own seeded row visible in every table, the other
    -- user's row invisible, and no row owned by anyone else at all.
    if not exists (select 1 from public.file_uploads where id = v_c_file)
       or exists (select 1 from public.file_uploads where id = v_o_file)
       or exists (select 1 from public.file_uploads
                   where user_id <> v_caller) then
      raise exception '% file_uploads read isolation failed', v_caller;
    end if;
    if not exists (select 1 from public.chats where id = v_c_chat)
       or exists (select 1 from public.chats where id = v_o_chat)
       or exists (select 1 from public.chats
                   where user_id <> v_caller) then
      raise exception '% chats read isolation failed', v_caller;
    end if;
    if not exists (select 1 from public.chat_messages where id = v_c_msg)
       or exists (select 1 from public.chat_messages where id = v_o_msg)
       or exists (select 1 from public.chat_messages m
                   join public.chats c on c.id = m.chat_id
                   where c.user_id <> v_caller) then
      raise exception '% chat_messages read isolation failed', v_caller;
    end if;
    if not exists (select 1 from public.chat_files
                    where chat_id = v_c_chat and file_id = v_c_file)
       or exists (select 1 from public.chat_files
                   where chat_id = v_o_chat)
       or exists (select 1 from public.chat_files cf
                   join public.chats c on c.id = cf.chat_id
                   where c.user_id <> v_caller) then
      raise exception '% chat_files read isolation failed', v_caller;
    end if;
    if not exists (select 1 from public.document_chunks
                    where id = v_c_chunk)
       or exists (select 1 from public.document_chunks
                   where id = v_o_chunk)
       or exists (select 1 from public.document_chunks
                   where user_id <> v_caller) then
      raise exception '% document_chunks read isolation failed', v_caller;
    end if;
    if not exists (select 1 from public.ai_usage
                    where request_id = v_c_req)
       or exists (select 1 from public.ai_usage
                   where request_id = v_o_req)
       or exists (select 1 from public.ai_usage
                   where user_id <> v_caller) then
      raise exception '% ai_usage read isolation failed', v_caller;
    end if;
    if not exists (select 1 from storage.objects
                    where bucket_id = 'documents'
                      and name = v_caller::text || '/'
                                 || case when v_caller::text like '1111%'
                                         then 'a.txt' else 'b.txt' end)
       or exists (select 1 from storage.objects
                   where bucket_id = 'documents'
                     and name like v_other::text || '/%') then
      raise exception '% storage.objects read isolation failed', v_caller;
    end if;
    if not exists (select 1 from storage.objects
                    where bucket_id = 'avatars'
                      and name = v_caller::text || '/'
                                 || case when v_caller::text like '1111%'
                                         then 'a.png' else 'b.png' end)
       or exists (select 1 from storage.objects
                   where bucket_id = 'avatars'
                     and name like v_other::text || '/%') then
      raise exception '% avatars read isolation failed', v_caller;
    end if;

    -- file_uploads: cross insert/update/delete, own scratch
    -- insert/update, ownership reassignment of the scratch row.
    begin
      insert into public.file_uploads
        (user_id, file_name, file_type, file_size, extracted_info)
      values (v_other, 'evil.txt', 'text/plain', 1, 'evil');
      raise exception '% inserted file for other user', v_caller;
    exception when insufficient_privilege then null;
    end;
    update public.file_uploads set file_name = 'pwned.txt'
     where id = v_o_file;
    get diagnostics n = row_count;
    if n <> 0 then raise exception '% updated other file', v_caller; end if;
    delete from public.file_uploads where id = v_o_file;
    get diagnostics n = row_count;
    if n <> 0 then raise exception '% deleted other file', v_caller; end if;
    insert into public.file_uploads
      (id, user_id, file_name, file_type, file_size, extracted_info)
    values (v_s_file, v_caller, 'scratch.txt', 'text/plain', 1, 'scratch');
    update public.file_uploads set file_name = 'scratch2.txt'
     where id = v_s_file;
    get diagnostics n = row_count;
    if n <> 1 then raise exception '% cannot update own file', v_caller; end if;
    begin
      update public.file_uploads set user_id = v_other where id = v_s_file;
      raise exception '% reassigned own file to other user', v_caller;
    exception when insufficient_privilege then null;
    end;
    begin
      update public.file_uploads set user_id = v_other where id = v_c_file;
      raise exception '% reassigned seeded file to other user', v_caller;
    exception when insufficient_privilege then null;
    end;

    -- chats: same matrix.
    begin
      insert into public.chats (user_id, title)
      values (v_other, 'evil chat');
      raise exception '% inserted chat for other user', v_caller;
    exception when insufficient_privilege then null;
    end;
    update public.chats set title = 'pwned' where id = v_o_chat;
    get diagnostics n = row_count;
    if n <> 0 then raise exception '% updated other chat', v_caller; end if;
    delete from public.chats where id = v_o_chat;
    get diagnostics n = row_count;
    if n <> 0 then raise exception '% deleted other chat', v_caller; end if;
    insert into public.chats (id, user_id, title)
    values (v_s_chat, v_caller, 'scratch chat');
    update public.chats set title = 'scratch chat 2' where id = v_s_chat;
    get diagnostics n = row_count;
    if n <> 1 then raise exception '% cannot update own chat', v_caller; end if;
    begin
      update public.chats set user_id = v_other where id = v_s_chat;
      raise exception '% reassigned own chat to other user', v_caller;
    exception when insufficient_privilege then null;
    end;
    begin
      update public.chats set user_id = v_other where id = v_c_chat;
      raise exception '% reassigned seeded chat to other user', v_caller;
    exception when insufficient_privilege then null;
    end;

    -- chat_messages: ownership is via the parent chat. Moving an
    -- own message into the other user's chat is reassignment.
    begin
      insert into public.chat_messages (chat_id, role, content, sequence)
      values (v_o_chat, 'user', 'evil', 99);
      raise exception '% inserted message into other chat', v_caller;
    exception when insufficient_privilege then null;
    end;
    update public.chat_messages set content = 'pwned' where id = v_o_msg;
    get diagnostics n = row_count;
    if n <> 0 then raise exception '% updated other message', v_caller; end if;
    delete from public.chat_messages where id = v_o_msg;
    get diagnostics n = row_count;
    if n <> 0 then raise exception '% deleted other message', v_caller; end if;
    insert into public.chat_messages
      (id, chat_id, role, content, sequence)
    values (v_s_msg, v_s_chat, 'user', 'scratch', 0);
    update public.chat_messages set content = 'scratch 2'
     where id = v_s_msg;
    get diagnostics n = row_count;
    if n <> 1 then
      raise exception '% cannot update own message', v_caller;
    end if;
    begin
      update public.chat_messages set chat_id = v_o_chat where id = v_s_msg;
      raise exception '% moved own message into other chat', v_caller;
    exception when insufficient_privilege then null;
    end;
    begin
      update public.chat_messages set chat_id = v_o_chat where id = v_c_msg;
      raise exception '% moved seeded message into other chat', v_caller;
    exception when insufficient_privilege then null;
    end;
    delete from public.chat_messages where id = v_s_msg;
    get diagnostics n = row_count;
    if n <> 1 then
      raise exception '% cannot delete own message', v_caller;
    end if;

    -- chat_files: both sides of the link must be owned. There is
    -- deliberately no UPDATE policy, so even own links cannot be
    -- updated (re-pointing a link is delete + insert).
    begin
      insert into public.chat_files (chat_id, file_id)
      values (v_s_chat, v_o_file);
      raise exception '% linked other file into own chat', v_caller;
    exception when insufficient_privilege then null;
    end;
    begin
      insert into public.chat_files (chat_id, file_id)
      values (v_c_chat, v_o_file);
      raise exception '% linked other file into seeded chat', v_caller;
    exception when insufficient_privilege then null;
    end;
    begin
      insert into public.chat_files (chat_id, file_id)
      values (v_o_chat, v_s_file);
      raise exception '% linked own file into other chat', v_caller;
    exception when insufficient_privilege then null;
    end;
    update public.chat_files set file_id = v_s_file
     where chat_id = v_o_chat and file_id = v_o_file;
    get diagnostics n = row_count;
    if n <> 0 then raise exception '% updated other chat_file', v_caller; end if;
    delete from public.chat_files
     where chat_id = v_o_chat and file_id = v_o_file;
    get diagnostics n = row_count;
    if n <> 0 then raise exception '% deleted other chat_file', v_caller; end if;
    insert into public.chat_files (chat_id, file_id)
    values (v_s_chat, v_s_file);
    update public.chat_files set file_id = v_c_file
     where chat_id = v_s_chat and file_id = v_s_file;
    get diagnostics n = row_count;
    if n <> 0 then
      raise exception '% chat_files update unexpectedly allowed', v_caller;
    end if;
    delete from public.chat_files
     where chat_id = v_s_chat and file_id = v_s_file;
    get diagnostics n = row_count;
    if n <> 1 then
      raise exception '% cannot delete own chat_file', v_caller;
    end if;

    -- document_chunks: user_id and the parent file must both be
    -- owned, on insert and on reassignment via update.
    begin
      insert into public.document_chunks
        (user_id, file_id, chunk_index, content, embedding)
      values (v_other, v_c_file, 98, 'evil', emb);
      raise exception '% inserted chunk for other user', v_caller;
    exception when insufficient_privilege then null;
    end;
    begin
      insert into public.document_chunks
        (user_id, file_id, chunk_index, content, embedding)
      values (v_caller, v_o_file, 98, 'evil', emb);
      raise exception '% inserted chunk against other file', v_caller;
    exception when insufficient_privilege then null;
    end;
    begin
      insert into public.document_chunks
        (user_id, file_id, chunk_index, content, embedding)
      values (v_other, v_o_file, 98, 'evil', emb);
      raise exception '% inserted chunk as other user/file', v_caller;
    exception when insufficient_privilege then null;
    end;
    update public.document_chunks set content = 'pwned'
     where id = v_o_chunk;
    get diagnostics n = row_count;
    if n <> 0 then raise exception '% updated other chunk', v_caller; end if;
    delete from public.document_chunks where id = v_o_chunk;
    get diagnostics n = row_count;
    if n <> 0 then raise exception '% deleted other chunk', v_caller; end if;
    insert into public.document_chunks
      (id, user_id, file_id, chunk_index, content, embedding)
    values (v_s_chunk, v_caller, v_s_file, 0, 'scratch chunk', emb);
    update public.document_chunks set content = 'scratch chunk 2'
     where id = v_s_chunk;
    get diagnostics n = row_count;
    if n <> 1 then raise exception '% cannot update own chunk', v_caller; end if;
    begin
      update public.document_chunks set user_id = v_other
       where id = v_s_chunk;
      raise exception '% reassigned own chunk to other user', v_caller;
    exception when insufficient_privilege then null;
    end;
    begin
      update public.document_chunks set file_id = v_o_file
       where id = v_s_chunk;
      raise exception '% re-pointed own chunk at other file', v_caller;
    exception when insufficient_privilege then null;
    end;
    begin
      update public.document_chunks set user_id = v_other
       where id = v_c_chunk;
      raise exception '% reassigned seeded chunk to other user', v_caller;
    exception when insufficient_privilege then null;
    end;
    delete from public.document_chunks where id = v_s_chunk;
    get diagnostics n = row_count;
    if n <> 1 then raise exception '% cannot delete own chunk', v_caller; end if;

    -- ai_usage: read-own only; direct writes are privilege-revoked
    -- for own and other rows alike (writes go through the RPCs).
    begin
      insert into public.ai_usage (user_id, request_id, action)
      values (v_caller, gen_random_uuid(), 'chat');
      raise exception '% direct ai_usage insert allowed (own)', v_caller;
    exception when insufficient_privilege then null;
    end;
    begin
      insert into public.ai_usage (user_id, request_id, action)
      values (v_other, gen_random_uuid(), 'chat');
      raise exception '% direct ai_usage insert allowed (other)', v_caller;
    exception when insufficient_privilege then null;
    end;
    begin
      update public.ai_usage set status = 'completed'
       where request_id = v_c_req;
      raise exception '% direct ai_usage update allowed (own)', v_caller;
    exception when insufficient_privilege then null;
    end;
    begin
      update public.ai_usage set user_id = v_other
       where request_id = v_c_req;
      raise exception '% direct ai_usage reassignment allowed', v_caller;
    exception when insufficient_privilege then null;
    end;
    begin
      delete from public.ai_usage where request_id = v_c_req;
      raise exception '% direct ai_usage delete allowed (own)', v_caller;
    exception when insufficient_privilege then null;
    end;
    begin
      delete from public.ai_usage where request_id = v_o_req;
      raise exception '% direct ai_usage delete allowed (other)', v_caller;
    exception when insufficient_privilege then null;
    end;

    -- session_registry: no client privilege at all, own or other.
    begin
      perform 1 from public.session_registry;
      raise exception '% can read session_registry', v_caller;
    exception when insufficient_privilege then null;
    end;
    begin
      insert into public.session_registry (user_id, session_id, status)
      values (v_caller, gen_random_uuid(), 'active');
      raise exception '% can insert into session_registry', v_caller;
    exception when insufficient_privilege then null;
    end;
    begin
      update public.session_registry set status = 'revoked'
       where user_id = v_other;
      raise exception '% can update session_registry', v_caller;
    exception when insufficient_privilege then null;
    end;
    begin
      delete from public.session_registry where user_id = v_other;
      raise exception '% can delete from session_registry', v_caller;
    exception when insufficient_privilege then null;
    end;

    -- storage.objects: owner-folder policies on the documents
    -- bucket. Renaming an own object into the other folder is
    -- ownership reassignment and must be denied by WITH CHECK.
    begin
      insert into storage.objects (bucket_id, name)
      values ('documents', v_other::text || '/evil.txt');
      raise exception '% uploaded into other storage folder', v_caller;
    exception when insufficient_privilege then null;
    end;
    begin
      insert into storage.objects (bucket_id, name)
      values ('other-bucket', v_caller::text || '/evil.txt');
      raise exception '% uploaded into non-documents bucket', v_caller;
    exception when insufficient_privilege then null;
    end;
    update storage.objects set name = v_caller::text || '/stolen.txt'
     where bucket_id = 'documents' and name like v_other::text || '/%';
    get diagnostics n = row_count;
    if n <> 0 then raise exception '% renamed other object', v_caller; end if;
    delete from storage.objects
     where bucket_id = 'documents' and name like v_other::text || '/%';
    get diagnostics n = row_count;
    if n <> 0 then raise exception '% deleted other object', v_caller; end if;
    insert into storage.objects (id, bucket_id, name, owner)
    values (v_s_obj, 'documents', v_caller::text || '/scratch.txt',
            v_caller);
    update storage.objects
       set name = v_caller::text || '/scratch-renamed.txt'
     where id = v_s_obj;
    get diagnostics n = row_count;
    if n <> 1 then raise exception '% cannot rename own object', v_caller; end if;
    begin
      update storage.objects set name = v_other::text || '/scratch.txt'
       where id = v_s_obj;
      raise exception '% moved own object into other folder', v_caller;
    exception when insufficient_privilege then null;
    end;
    delete from storage.objects where id = v_s_obj;
    get diagnostics n = row_count;
    if n <> 1 then raise exception '% cannot delete own object', v_caller; end if;

    -- storage.objects: same owner-folder matrix on the avatars
    -- bucket (profile pictures), including renaming an own avatar
    -- into the other folder.
    begin
      insert into storage.objects (bucket_id, name)
      values ('avatars', v_other::text || '/evil.png');
      raise exception '% uploaded avatar into other storage folder', v_caller;
    exception when insufficient_privilege then null;
    end;
    update storage.objects set name = v_caller::text || '/stolen.png'
     where bucket_id = 'avatars' and name like v_other::text || '/%';
    get diagnostics n = row_count;
    if n <> 0 then raise exception '% renamed other avatar', v_caller; end if;
    delete from storage.objects
     where bucket_id = 'avatars' and name like v_other::text || '/%';
    get diagnostics n = row_count;
    if n <> 0 then raise exception '% deleted other avatar', v_caller; end if;
    insert into storage.objects (id, bucket_id, name, owner)
    values (v_s_obj, 'avatars', v_caller::text || '/scratch.png',
            v_caller);
    update storage.objects
       set name = v_caller::text || '/scratch-renamed.png'
     where id = v_s_obj;
    get diagnostics n = row_count;
    if n <> 1 then raise exception '% cannot rename own avatar', v_caller; end if;
    begin
      update storage.objects set name = v_other::text || '/scratch.png'
       where id = v_s_obj;
      raise exception '% moved own avatar into other folder', v_caller;
    exception when insufficient_privilege then null;
    end;
    delete from storage.objects where id = v_s_obj;
    get diagnostics n = row_count;
    if n <> 1 then raise exception '% cannot delete own avatar', v_caller; end if;

    -- Positive delete controls for the scratch chat and file.
    delete from public.chats where id = v_s_chat;
    get diagnostics n = row_count;
    if n <> 1 then raise exception '% cannot delete own chat', v_caller; end if;
    delete from public.file_uploads where id = v_s_file;
    get diagnostics n = row_count;
    if n <> 1 then raise exception '% cannot delete own file', v_caller; end if;
  end loop;
end $$;

-- ------------------------------------------------------------------
-- match_document_chunks with real embeddings. Threshold -1 admits
-- every similarity, so an empty cross-user result can only come
-- from ownership filtering, never from the threshold.
-- ------------------------------------------------------------------
do $$
declare
  r record;
  n integer;
  hit record;
  v_caller uuid; v_c_session uuid; v_c_file uuid;
  v_o_file uuid; v_c_chunk uuid; v_c_content text;
  emb_c extensions.vector;
  emb_o extensions.vector;
begin
  for r in
    select * from (values
      ('11111111-1111-1111-1111-111111111111'::uuid,
       'a1111111-1111-4111-8111-111111111111'::uuid,
       'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid,
       'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::uuid,
       'a2000000-0000-4000-8000-00000000000a'::uuid, 'secret A chunk'),
      ('22222222-2222-2222-2222-222222222222'::uuid,
       'a2222222-2222-4222-8222-222222222222'::uuid,
       'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::uuid,
       'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid,
       'b2000000-0000-4000-8000-00000000000b'::uuid, 'secret B chunk')
    ) as t(caller, c_session, c_file, o_file, c_chunk, c_content)
  loop
    v_caller := r.caller; v_c_session := r.c_session;
    v_c_file := r.c_file; v_o_file := r.o_file;
    v_c_chunk := r.c_chunk; v_c_content := r.c_content;
    perform set_config('test.uid', v_caller::text, false);
    perform set_config('test.session_id', v_c_session::text, false);
    if v_caller::text like '1111%' then
      emb_c := ('[1' || repeat(',0', 767) || ']')::extensions.vector;
      emb_o := ('[0,1' || repeat(',0', 766) || ']')::extensions.vector;
    else
      emb_c := ('[0,1' || repeat(',0', 766) || ']')::extensions.vector;
      emb_o := ('[1' || repeat(',0', 767) || ']')::extensions.vector;
    end if;

    -- Own embedding, no filter: exactly the own chunk, similarity 1.
    select count(*) into n
      from public.match_document_chunks(emb_c, 8, null, -1.0);
    if n <> 1 then
      raise exception '% match unfiltered returned % rows', v_caller, n;
    end if;
    select * into hit
      from public.match_document_chunks(emb_c, 8, null, -1.0);
    if hit.id <> v_c_chunk or hit.file_id <> v_c_file
       or hit.content <> v_c_content or hit.similarity < 0.99 then
      raise exception '% match returned wrong chunk: %', v_caller, hit;
    end if;
    -- Other user's embedding, no filter: still only the own chunk
    -- (similarity 0), never the other user's perfect match.
    select count(*) into n
      from public.match_document_chunks(emb_o, 8, null, -1.0);
    if n <> 1 then
      raise exception '% match with other embedding returned % rows',
        v_caller, n;
    end if;
    select * into hit
      from public.match_document_chunks(emb_o, 8, null, -1.0);
    if hit.id <> v_c_chunk then
      raise exception '% match leaked other chunk: %', v_caller, hit;
    end if;
    -- Explicit filter on the other user's file: nothing, even with
    -- that file's own embedding and threshold -1.
    select count(*) into n from public.match_document_chunks(
      emb_o, 8, array[v_o_file], -1.0);
    if n <> 0 then
      raise exception '% match filtered to other file returned % rows',
        v_caller, n;
    end if;
    -- Explicit filter on the own file at the production threshold.
    select count(*) into n from public.match_document_chunks(
      emb_c, 8, array[v_c_file], 0.35);
    if n <> 1 then
      raise exception '% match filtered to own file returned % rows',
        v_caller, n;
    end if;
  end loop;
end $$;

-- ------------------------------------------------------------------
-- replace_chat_messages and blank_document_citations cross-user,
-- with the victim's rows verified unchanged by switching identity,
-- plus positive controls on scratch chats.
-- ------------------------------------------------------------------
do $$
declare
  r record;
  n integer;
  txt text;
  v_caller uuid; v_other uuid; v_c_session uuid;
  v_o_session uuid; v_o_chat uuid; v_o_msg uuid; v_o_file uuid;
  v_o_content text; v_o_excerpt text; v_s_chat uuid; v_s_doc uuid;
begin
  for r in
    select * from (values
      ('11111111-1111-1111-1111-111111111111'::uuid,
       '22222222-2222-2222-2222-222222222222'::uuid,
       'a1111111-1111-4111-8111-111111111111'::uuid,
       'a2222222-2222-4222-8222-222222222222'::uuid,
       'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee'::uuid,
       'b1000000-0000-4000-8000-00000000000b'::uuid,
       'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'::uuid,
       'secret B message', 'secret B excerpt',
       'a6010000-0000-4000-8000-00000000000a'::uuid,
       'a9990000-0000-4000-8000-00000000000a'::uuid),
      ('22222222-2222-2222-2222-222222222222'::uuid,
       '11111111-1111-1111-1111-111111111111'::uuid,
       'a2222222-2222-4222-8222-222222222222'::uuid,
       'a1111111-1111-4111-8111-111111111111'::uuid,
       'cccccccc-cccc-cccc-cccc-cccccccccccc'::uuid,
       'a1000000-0000-4000-8000-00000000000a'::uuid,
       'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid,
       'secret A message', 'secret A excerpt',
       'b6010000-0000-4000-8000-00000000000b'::uuid,
       'b9990000-0000-4000-8000-00000000000b'::uuid)
    ) as t(caller, other, c_session, o_session, o_chat, o_msg, o_file,
           o_content, o_excerpt, s_chat, s_doc)
  loop
    v_caller := r.caller; v_other := r.other;
    v_c_session := r.c_session; v_o_session := r.o_session;
    v_o_chat := r.o_chat; v_o_msg := r.o_msg; v_o_file := r.o_file;
    v_o_content := r.o_content; v_o_excerpt := r.o_excerpt;
    v_s_chat := r.s_chat; v_s_doc := r.s_doc;
    perform set_config('test.uid', v_caller::text, false);
    perform set_config('test.session_id', v_c_session::text, false);

    begin
      perform public.replace_chat_messages(
        v_o_chat,
        '[{"role":"user","content":"pwned"}]'::jsonb);
      raise exception '% replaced other chat messages', v_caller;
    exception when insufficient_privilege then null;
    end;
    n := public.blank_document_citations(v_o_file);
    if n <> 0 then
      raise exception '% blanked % of other citations', v_caller, n;
    end if;

    -- Victim's message and citation are untouched.
    perform set_config('test.uid', v_other::text, false);
    perform set_config('test.session_id', v_o_session::text, false);
    select content into txt from public.chat_messages where id = v_o_msg;
    if txt is distinct from v_o_content then
      raise exception 'other message changed by %: %', v_caller, txt;
    end if;
    select citations -> 0 ->> 'content' into txt
      from public.chat_messages where id = v_o_msg;
    if txt is distinct from v_o_excerpt then
      raise exception 'other citation changed by %: %', v_caller, txt;
    end if;

    -- Positive controls on a scratch chat owned by the caller.
    perform set_config('test.uid', v_caller::text, false);
    perform set_config('test.session_id', v_c_session::text, false);
    insert into public.chats (id, user_id, title)
    values (v_s_chat, v_caller, 'rpc scratch');
    n := public.replace_chat_messages(
      v_s_chat,
      '[{"role":"user","content":"one"},'
      '{"role":"assistant","content":"two"}]'::jsonb);
    if n <> 2 then
      raise exception '% replace own chat returned %', v_caller, n;
    end if;
    select count(*) into n from public.chat_messages
     where chat_id = v_s_chat;
    if n <> 2 then
      raise exception '% replace own chat left % rows', v_caller, n;
    end if;
    -- Re-saving the same chat replaces, never duplicates.
    n := public.replace_chat_messages(
      v_s_chat, '[{"role":"user","content":"only"}]'::jsonb);
    select count(*) into n from public.chat_messages
     where chat_id = v_s_chat;
    if n <> 1 then
      raise exception '% re-save duplicated messages: % rows', v_caller, n;
    end if;
    insert into public.chat_messages
      (chat_id, role, content, citations, sequence)
    values (v_s_chat, 'assistant', 'citing scratch',
            jsonb_build_array(jsonb_build_object(
              'documentId', v_s_doc::text,
              'content', 'scratch excerpt',
              'fileName', 'scratch.txt')), 1);
    n := public.blank_document_citations(v_s_doc);
    if n <> 1 then
      raise exception '% blank own citations returned %', v_caller, n;
    end if;
    select citations -> 0 ->> 'content' into txt
      from public.chat_messages
     where chat_id = v_s_chat and sequence = 1;
    if txt is distinct from '' then
      raise exception '% blank own citation left content %', v_caller, txt;
    end if;
    delete from public.chats where id = v_s_chat;
  end loop;
end $$;

-- ------------------------------------------------------------------
-- reserve_ai_request / record_ai_usage: cross-user recording must
-- not touch the other user's reserved row (verified immediately,
-- before the owner completes it), reservations are visible only to
-- their owner, and the daily quota denies past the limit.
-- ------------------------------------------------------------------
do $$
declare
  a uuid := '11111111-1111-1111-1111-111111111111';
  b uuid := '22222222-2222-2222-2222-222222222222';
  sa uuid := 'a1111111-1111-4111-8111-111111111111';
  sb uuid := 'a2222222-2222-4222-8222-222222222222';
  req_a uuid := 'a3000000-0000-4000-8000-00000000000a';
  req_b uuid := 'b3000000-0000-4000-8000-00000000000b';
  req_new uuid := 'a3010000-0000-4000-8000-00000000000a';
  ok boolean;
  st text;
  tok integer;
begin
  -- B tries to complete A's reservation, A tries B's.
  perform set_config('test.uid', b::text, false);
  perform set_config('test.session_id', sb::text, false);
  perform public.record_ai_usage(req_a, 999, 999, 'completed');
  perform set_config('test.uid', a::text, false);
  perform set_config('test.session_id', sa::text, false);
  select status, input_tokens into st, tok
    from public.ai_usage where request_id = req_a;
  if st <> 'reserved' or tok is not null then
    raise exception 'B recorded usage against A reservation: % %', st, tok;
  end if;
  perform public.record_ai_usage(req_b, 999, 999, 'completed');
  perform set_config('test.uid', b::text, false);
  perform set_config('test.session_id', sb::text, false);
  select status, input_tokens into st, tok
    from public.ai_usage where request_id = req_b;
  if st <> 'reserved' or tok is not null then
    raise exception 'A recorded usage against B reservation: % %', st, tok;
  end if;

  -- Owners complete their own rows with distinct token counts.
  perform public.record_ai_usage(req_b, 21, 22, 'completed');
  perform set_config('test.uid', a::text, false);
  perform set_config('test.session_id', sa::text, false);
  perform public.record_ai_usage(req_a, 11, 12, 'completed');
  select status, input_tokens into st, tok
    from public.ai_usage where request_id = req_a;
  if st <> 'completed' or tok <> 11 then
    raise exception 'A cannot record own usage: % %', st, tok;
  end if;

  -- A reservation is invisible to B.
  select allowed into ok
    from public.reserve_ai_request(req_new, 'chat', 10, 10, 100000);
  if not ok then raise exception 'A reservation denied'; end if;
  perform set_config('test.uid', b::text, false);
  perform set_config('test.session_id', sb::text, false);
  if exists (select 1 from public.ai_usage where request_id = req_new) then
    raise exception 'B sees A reservation row';
  end if;

  -- Quota: limit 2, third request denied.
  select allowed into ok from public.reserve_ai_request(
    gen_random_uuid(), 'chat', 10, 2, 100000);
  if not ok then raise exception 'B first reservation denied'; end if;
  select allowed into ok from public.reserve_ai_request(
    gen_random_uuid(), 'chat', 10, 2, 100000);
  if not ok then raise exception 'B second reservation denied'; end if;
  select allowed into ok from public.reserve_ai_request(
    gen_random_uuid(), 'chat', 10, 2, 100000);
  if ok then raise exception 'quota did not deny third request'; end if;
end $$;

-- ------------------------------------------------------------------
-- Session RPCs are service-role only; session_is_active answers
-- only for the caller's own active session.
-- ------------------------------------------------------------------
select set_config('test.uid',
  '22222222-2222-2222-2222-222222222222', false);
select set_config('test.session_id',
  'a2222222-2222-4222-8222-222222222222', false);
do $$
declare
  b uuid := '22222222-2222-2222-2222-222222222222';
begin
  if not public.session_is_active() then
    raise exception 'B active session reported inactive';
  end if;
  begin
    perform 1 from public.register_session(
      b, 'a9999999-9999-4999-8999-999999999999', 'spoofed');
    raise exception 'authenticated can call register_session';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.heartbeat_session(
      b, 'a2222222-2222-4222-8222-222222222222');
    raise exception 'authenticated can call heartbeat_session';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.list_sessions(
      b, 'a2222222-2222-4222-8222-222222222222');
    raise exception 'authenticated can call list_sessions';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.release_session(
      b, 'a2222222-2222-4222-8222-222222222222');
    raise exception 'authenticated can call release_session';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.revoke_session(
      b, 'a2222222-2222-4222-8222-222222222222', null, true);
    raise exception 'authenticated can call revoke_session';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.session_registry_lock(b);
    raise exception 'authenticated can call session_registry_lock';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.session_registry_expire_stale(b);
    raise exception 'authenticated can call session_registry_expire_stale';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.session_registry_active_count(b);
    raise exception 'authenticated can call session_registry_active_count';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.session_registry_list(
      b, 'a2222222-2222-4222-8222-222222222222');
    raise exception 'authenticated can call session_registry_list';
  exception when insufficient_privilege then null;
  end;
  -- The other user's session_id does not activate this user.
  perform set_config('test.session_id',
    'a1111111-1111-4111-8111-111111111111', false);
  if public.session_is_active() then
    raise exception 'B active with A session_id';
  end if;
  perform set_config('test.session_id',
    'a2222222-2222-4222-8222-222222222222', false);
end $$;

-- ------------------------------------------------------------------
-- Unregistered session: a valid user id with a session_id that has
-- no active registry row reads and writes nothing (restrictive
-- policies), including through the invoker RPCs and storage.
-- ------------------------------------------------------------------
select set_config('test.session_id',
  'a8888888-8888-4888-8888-888888888888', false);
do $$
declare
  n integer;
  emb extensions.vector :=
    ('[0,1' || repeat(',0', 766) || ']')::extensions.vector;
begin
  if public.session_is_active() then
    raise exception 'unregistered session reported active';
  end if;
  if exists (select 1 from public.file_uploads)
     or exists (select 1 from public.chats)
     or exists (select 1 from public.chat_messages)
     or exists (select 1 from public.chat_files)
     or exists (select 1 from public.document_chunks)
     or exists (select 1 from public.ai_usage)
     or exists (select 1 from storage.objects
                 where bucket_id in ('documents', 'avatars')) then
    raise exception 'unregistered session can read protected rows';
  end if;
  select count(*) into n
    from public.match_document_chunks(emb, 8, null, -1.0);
  if n <> 0 then
    raise exception 'unregistered session matched % chunks', n;
  end if;
  if public.blank_document_citations(
       'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb') <> 0 then
    raise exception 'unregistered session blanked citations';
  end if;
  begin
    insert into public.chats (user_id, title)
    values ('22222222-2222-2222-2222-222222222222', 'unregistered write');
    raise exception 'unregistered session can write chats';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into storage.objects (bucket_id, name)
    values ('documents',
            '22222222-2222-2222-2222-222222222222/evil.txt');
    raise exception 'unregistered session can upload objects';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into storage.objects (bucket_id, name)
    values ('avatars',
            '22222222-2222-2222-2222-222222222222/evil.png');
    raise exception 'unregistered session can upload avatars';
  exception when insufficient_privilege then null;
  end;
  update public.chats set title = 'pwned'
   where id = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'unregistered session updated own chat';
  end if;
  delete from public.chats
   where id = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'unregistered session deleted own chat';
  end if;
  begin
    perform public.replace_chat_messages(
      'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
      '[{"role":"user","content":"pwned"}]'::jsonb);
    raise exception 'unregistered session replaced messages';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.reserve_ai_request(
      gen_random_uuid(), 'chat', 10, 100, 100000);
    raise exception 'unregistered session reserved AI quota';
  exception when insufficient_privilege then null;
  end;
end $$;
-- Restoring the registered session restores access.
select set_config('test.session_id',
  'a2222222-2222-4222-8222-222222222222', false);
do $$ begin
  if not exists (select 1 from public.chats
                  where id = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee') then
    raise exception 'B cannot read own chat after session restore';
  end if;
end $$;
reset role;

-- ------------------------------------------------------------------
-- Anonymous role: same read/write matrix, no RPC execution.
-- ------------------------------------------------------------------
set role anon;
select set_config('test.uid', '', false);
select set_config('test.session_id', '', false);
do $$
declare
  n integer;
  emb extensions.vector :=
    ('[1' || repeat(',0', 767) || ']')::extensions.vector;
begin
  if exists (select 1 from public.file_uploads)
     or exists (select 1 from public.chats)
     or exists (select 1 from public.chat_messages)
     or exists (select 1 from public.chat_files)
     or exists (select 1 from public.document_chunks)
     or exists (select 1 from public.ai_usage)
     or exists (select 1 from storage.objects
                 where bucket_id = 'documents') then
    raise exception 'anon can read protected rows';
  end if;
  begin
    perform 1 from public.session_registry;
    raise exception 'anon can read session_registry';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.file_uploads
      (user_id, file_name, file_type, file_size, extracted_info)
    values ('11111111-1111-1111-1111-111111111111',
            'evil.txt', 'text/plain', 1, 'evil');
    raise exception 'anon inserted file_uploads';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.chats (user_id, title)
    values ('11111111-1111-1111-1111-111111111111', 'evil');
    raise exception 'anon inserted chats';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.chat_messages (chat_id, role, content, sequence)
    values ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'user', 'evil', 99);
    raise exception 'anon inserted chat_messages';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.chat_files (chat_id, file_id)
    values ('cccccccc-cccc-cccc-cccc-cccccccccccc',
            'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
    raise exception 'anon inserted chat_files';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.document_chunks
      (user_id, file_id, chunk_index, content, embedding)
    values ('11111111-1111-1111-1111-111111111111',
            'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 98, 'evil', emb);
    raise exception 'anon inserted document_chunks';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.ai_usage (user_id, request_id, action)
    values ('11111111-1111-1111-1111-111111111111',
            gen_random_uuid(), 'chat');
    raise exception 'anon inserted ai_usage';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.session_registry (user_id, session_id, status)
    values ('11111111-1111-1111-1111-111111111111',
            gen_random_uuid(), 'active');
    raise exception 'anon inserted session_registry';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into storage.objects (bucket_id, name)
    values ('documents',
            '11111111-1111-1111-1111-111111111111/evil.txt');
    raise exception 'anon inserted storage.objects';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into storage.objects (bucket_id, name)
    values ('avatars',
            '11111111-1111-1111-1111-111111111111/evil.png');
    raise exception 'anon inserted avatars';
  exception when insufficient_privilege then null;
  end;
  update public.file_uploads set file_name = 'pwned.txt';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'anon updated file_uploads'; end if;
  update public.chats set title = 'pwned';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'anon updated chats'; end if;
  update public.chat_messages set content = 'pwned';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'anon updated chat_messages'; end if;
  update public.chat_files
     set file_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'anon updated chat_files'; end if;
  update public.document_chunks set content = 'pwned';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'anon updated document_chunks'; end if;
  update storage.objects set name = 'pwned.txt'
   where bucket_id in ('documents', 'avatars');
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'anon updated storage.objects'; end if;
  delete from public.file_uploads;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'anon deleted file_uploads'; end if;
  delete from public.chats;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'anon deleted chats'; end if;
  delete from public.chat_messages;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'anon deleted chat_messages'; end if;
  delete from public.chat_files;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'anon deleted chat_files'; end if;
  delete from public.document_chunks;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'anon deleted document_chunks'; end if;
  delete from storage.objects where bucket_id in ('documents', 'avatars');
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'anon deleted storage.objects'; end if;
  begin
    update public.ai_usage set status = 'completed';
    raise exception 'anon updated ai_usage';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.ai_usage;
    raise exception 'anon deleted ai_usage';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.session_registry set status = 'revoked';
    raise exception 'anon updated session_registry';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.session_registry;
    raise exception 'anon deleted session_registry';
  exception when insufficient_privilege then null;
  end;

  -- No RPC is callable by anon, user-facing or service-role.
  begin
    perform 1 from public.match_document_chunks(emb, 8, null, -1.0);
    raise exception 'anon can call match_document_chunks';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.replace_chat_messages(
      'cccccccc-cccc-cccc-cccc-cccccccccccc', '[]'::jsonb);
    raise exception 'anon can call replace_chat_messages';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.reserve_ai_request(
      gen_random_uuid(), 'chat', 10, 100, 100000);
    raise exception 'anon can call reserve_ai_request';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.record_ai_usage(
      'a3000000-0000-4000-8000-00000000000a', 1, 1, 'completed');
    raise exception 'anon can call record_ai_usage';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.blank_document_citations(
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
    raise exception 'anon can call blank_document_citations';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.session_is_active();
    raise exception 'anon can call session_is_active';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.register_session(
      '11111111-1111-1111-1111-111111111111',
      'a9999999-9999-4999-8999-999999999999', 'spoofed');
    raise exception 'anon can call register_session';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.heartbeat_session(
      '11111111-1111-1111-1111-111111111111',
      'a1111111-1111-4111-8111-111111111111');
    raise exception 'anon can call heartbeat_session';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.list_sessions(
      '11111111-1111-1111-1111-111111111111',
      'a1111111-1111-4111-8111-111111111111');
    raise exception 'anon can call list_sessions';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.release_session(
      '11111111-1111-1111-1111-111111111111',
      'a1111111-1111-4111-8111-111111111111');
    raise exception 'anon can call release_session';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.revoke_session(
      '11111111-1111-1111-1111-111111111111',
      'a1111111-1111-4111-8111-111111111111', null, true);
    raise exception 'anon can call revoke_session';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.session_registry_lock(
      '11111111-1111-1111-1111-111111111111');
    raise exception 'anon can call session_registry_lock';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.session_registry_list(
      '11111111-1111-1111-1111-111111111111',
      'a1111111-1111-4111-8111-111111111111');
    raise exception 'anon can call session_registry_list';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- ------------------------------------------------------------------
-- Privilege catalog: anon/PUBLIC execute nothing, authenticated
-- executes only the user-facing RPCs, and the direct-write
-- revocations on ai_usage / session_registry are in place. This
-- catches grant regressions that behaviour alone would miss (for
-- example anon execute on a function that also checks auth.uid()).
-- ------------------------------------------------------------------
do $$
declare fn text;
begin
  foreach fn in array array[
    'replace_chat_messages', 'match_document_chunks',
    'reserve_ai_request', 'record_ai_usage',
    'blank_document_citations', 'register_session',
    'heartbeat_session', 'list_sessions', 'release_session',
    'revoke_session', 'session_is_active', 'session_registry_lock',
    'session_registry_expire_stale', 'session_registry_active_count',
    'session_registry_list']
  loop
    if exists (select 1 from information_schema.routine_privileges
      where routine_schema = 'public' and routine_name = fn
        and grantee in ('anon', 'PUBLIC')
        and privilege_type = 'EXECUTE')
    then raise exception 'anon/public can execute %', fn; end if;
  end loop;
  foreach fn in array array[
    'register_session', 'heartbeat_session', 'list_sessions',
    'release_session', 'revoke_session', 'session_registry_lock',
    'session_registry_expire_stale', 'session_registry_active_count',
    'session_registry_list']
  loop
    if exists (select 1 from information_schema.routine_privileges
      where routine_schema = 'public' and routine_name = fn
        and grantee = 'authenticated' and privilege_type = 'EXECUTE')
    then raise exception 'authenticated can execute %', fn; end if;
  end loop;
  foreach fn in array array[
    'replace_chat_messages', 'match_document_chunks',
    'reserve_ai_request', 'record_ai_usage',
    'blank_document_citations', 'session_is_active']
  loop
    if not exists (select 1 from information_schema.routine_privileges
      where routine_schema = 'public' and routine_name = fn
        and grantee = 'authenticated' and privilege_type = 'EXECUTE')
    then raise exception 'authenticated cannot execute %', fn; end if;
  end loop;
  if exists (select 1 from information_schema.table_privileges
    where table_schema = 'public' and table_name = 'session_registry'
      and grantee in ('anon', 'authenticated', 'PUBLIC'))
  then raise exception 'client role has session_registry privilege'; end if;
  if exists (select 1 from information_schema.table_privileges
    where table_schema = 'public' and table_name = 'ai_usage'
      and grantee in ('anon', 'authenticated', 'PUBLIC')
      and privilege_type in ('INSERT', 'UPDATE', 'DELETE'))
  then raise exception 'client role can write ai_usage directly'; end if;
end $$;

-- ------------------------------------------------------------------
-- Final integrity as superuser: every seeded row survived the
-- matrix unchanged, usage rows carry only their owner's tokens,
-- and both registry sessions are still active.
-- ------------------------------------------------------------------
do $$
declare n integer;
begin
  select count(*) into n from public.file_uploads
   where (id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
          and user_id = '11111111-1111-1111-1111-111111111111'
          and file_name = 'a.txt' and extracted_info = 'secret A')
      or (id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
          and user_id = '22222222-2222-2222-2222-222222222222'
          and file_name = 'b.txt' and extracted_info = 'secret B');
  if n <> 2 then raise exception 'seeded files changed: % intact', n; end if;
  select count(*) into n from public.chats
   where (id = 'cccccccc-cccc-cccc-cccc-cccccccccccc'
          and user_id = '11111111-1111-1111-1111-111111111111'
          and title = 'A chat')
      or (id = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee'
          and user_id = '22222222-2222-2222-2222-222222222222'
          and title = 'B chat');
  if n <> 2 then raise exception 'seeded chats changed: % intact', n; end if;
  select count(*) into n from public.chat_messages
   where (id = 'a1000000-0000-4000-8000-00000000000a'
          and content = 'secret A message'
          and citations -> 0 ->> 'content' = 'secret A excerpt')
      or (id = 'b1000000-0000-4000-8000-00000000000b'
          and content = 'secret B message'
          and citations -> 0 ->> 'content' = 'secret B excerpt');
  if n <> 2 then raise exception 'seeded messages changed: % intact', n; end if;
  select count(*) into n from public.chat_files
   where (chat_id = 'cccccccc-cccc-cccc-cccc-cccccccccccc'
          and file_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')
      or (chat_id = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee'
          and file_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
  if n <> 2 then raise exception 'seeded chat_files changed: %', n; end if;
  select count(*) into n from public.document_chunks
   where (id = 'a2000000-0000-4000-8000-00000000000a'
          and user_id = '11111111-1111-1111-1111-111111111111'
          and content = 'secret A chunk')
      or (id = 'b2000000-0000-4000-8000-00000000000b'
          and user_id = '22222222-2222-2222-2222-222222222222'
          and content = 'secret B chunk');
  if n <> 2 then raise exception 'seeded chunks changed: % intact', n; end if;
  select count(*) into n from public.ai_usage
   where (request_id = 'a3000000-0000-4000-8000-00000000000a'
          and user_id = '11111111-1111-1111-1111-111111111111'
          and status = 'completed'
          and input_tokens = 11 and output_tokens = 12)
      or (request_id = 'b3000000-0000-4000-8000-00000000000b'
          and user_id = '22222222-2222-2222-2222-222222222222'
          and status = 'completed'
          and input_tokens = 21 and output_tokens = 22);
  if n <> 2 then raise exception 'seeded usage changed: % intact', n; end if;
  select count(*) into n from storage.objects
   where bucket_id = 'documents'
     and name in ('11111111-1111-1111-1111-111111111111/a.txt',
                  '22222222-2222-2222-2222-222222222222/b.txt');
  if n <> 2 then raise exception 'seeded objects changed: % intact', n; end if;
  select count(*) into n from public.session_registry
   where status = 'active'
     and (user_id, session_id) in (
       ('11111111-1111-1111-1111-111111111111',
        'a1111111-1111-4111-8111-111111111111'),
       ('22222222-2222-2222-2222-222222222222',
        'a2222222-2222-4222-8222-222222222222'));
  if n <> 2 then raise exception 'seeded sessions changed: % intact', n; end if;
end $$;

select set_config('test.uid', '', false);
select set_config('test.session_id', '', false);
select 'RLS isolation checks passed' as result;
