-- Profile pictures: private owner-scoped avatar storage.
--
-- Objects live at <user_id>/<uuid>.<ext> in the private `avatars`
-- bucket (JPEG/PNG/WebP, 2 MB cap enforced by the bucket and again
-- by the avatar Netlify function, which validates image content
-- server-side before upload). The current object path is stored in
-- the user's auth metadata as `avatar_path`; the client renders it
-- through a short-lived signed URL, so the bucket never needs
-- public access. No anon/public policies are created.
--
-- Idempotent; safe to re-run. Apply before (or together with)
-- deploying the avatar function: until this migration runs, the
-- function reports profile photo storage as unavailable and the
-- rest of the app is unaffected. Export a backup first (free tier
-- has no automatic backups).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 2097152,
  array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Owner-folder CRUD, mirroring the documents bucket policies.
drop policy if exists "Users read own profile picture" on storage.objects;
create policy "Users read own profile picture" on storage.objects
  for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "Users upload own profile picture" on storage.objects;
create policy "Users upload own profile picture" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "Users update own profile picture" on storage.objects;
create policy "Users update own profile picture" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "Users delete own profile picture" on storage.objects;
create policy "Users delete own profile picture" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- Extend the restrictive active-session policy (20261225000100) to
-- the avatars bucket: a revoked / over-limit session can neither
-- read (signed URLs included) nor write profile pictures, even
-- though its access token is still valid. Service-role access
-- (avatar function, account deletion cleanup) bypasses RLS.
drop policy if exists "Active session required" on storage.objects;
create policy "Active session required" on storage.objects
  as restrictive for all to authenticated
  using (bucket_id not in ('documents', 'avatars')
         or (select public.session_is_active()))
  with check (bucket_id not in ('documents', 'avatars')
              or (select public.session_is_active()));
