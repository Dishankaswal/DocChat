// Profile picture upload / removal. The secret/service key exists
// only in Netlify env (never repo/browser); without it this returns
// 501 and the UI explains uploads are unavailable. Requires a valid
// session that is one of the account's active sessions.
//
// POST   raw image bytes with an image/jpeg|png|webp content type.
//        Content is validated server-side (magic bytes, structure,
//        dimensions, 2 MB cap) before upload to the private avatars
//        bucket at <user_id>/<uuid>.<ext>. The path is stored in
//        user metadata as avatar_path; any OAuth avatar_url/picture
//        metadata is left untouched and remains the fallback when
//        the custom photo is removed. The replaced object is
//        deleted only after the metadata update succeeds, and the
//        new object is rolled back if it fails.
// DELETE clears avatar_path first (so the photo stops rendering
//        even if object cleanup needs a retry), then removes every
//        object in the owner's avatar folder, including orphans
//        from earlier replacements. Idempotent.
//
// Until migration 20261228000100_profile_avatars.sql is applied the
// bucket does not exist and uploads return 503; nothing else in the
// app depends on this function.
import { createClient } from '@supabase/supabase-js';
import { requireActiveSession } from './_lib/sessionGuard.mjs';
import {
  AVATAR_MAX_BYTES,
  isOwnAvatarPath,
  validateAvatarImage,
} from './_lib/avatarImage.mjs';

const json = (body, status) => Response.json(body, { status });
const attempts = new Map();
const RATE_LIMIT = 30;
const RATE_WINDOW_MS = 60 * 60 * 1000;

function rateLimited(userId) {
  const now = Date.now();
  const recent = (attempts.get(userId) || []).filter(
    (t) => now - t < RATE_WINDOW_MS
  );
  if (recent.length >= RATE_LIMIT) {
    attempts.set(userId, recent);
    return true;
  }
  recent.push(now);
  attempts.set(userId, recent);
  return false;
}

function bucketMissing(error) {
  const message = String(error?.message || '').toLowerCase();
  return message.includes('bucket not found') || error?.statusCode === '404' ||
    error?.status === 404;
}

const storageUnavailable = () => json({
  error: 'Profile photo storage is not available yet. Please try again later.',
  code: 'avatar_storage_unavailable',
}, 503);

async function removeFolderObjects(admin, userId) {
  for (;;) {
    const { data: objects, error: listError } = await admin.storage
      .from('avatars').list(userId, { limit: 1000, offset: 0 });
    if (listError) throw listError;
    if (!objects?.length) return;
    const { error: removeError } = await admin.storage.from('avatars')
      .remove(objects.map((o) => `${userId}/${o.name}`));
    if (removeError) throw removeError;
  }
}

export default async function handler(request) {
  if (request.method !== 'POST' && request.method !== 'DELETE')
    return json({ error: 'Method not allowed' }, 405);
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const publishable = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_KEY;
  const secret = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !publishable) return json({ error: 'Server configuration error' }, 500);
  if (!secret)
    return json({ error: 'Profile photo upload is not enabled yet. Contact the site owner.' }, 501);

  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Unauthorized' }, 401);
  const asUser = createClient(url, publishable, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: { user }, error } = await asUser.auth.getUser(token);
  if (error || !user) return json({ error: 'Unauthorized' }, 401);

  // A revoked or over-limit session cannot change the profile
  // picture, matching the restrictive storage policies.
  const sessionCheck = await requireActiveSession(asUser);
  if (!sessionCheck.ok)
    return json({ error: sessionCheck.error, code: sessionCheck.code }, sessionCheck.status);

  if (rateLimited(user.id))
    return json({ error: 'Too many profile photo changes. Try again later.' }, 429);

  const admin = createClient(url, secret, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  // Re-read metadata through the admin API immediately before
  // writing it back, so a concurrent profile change (for example a
  // username save on another device) is not reverted by a stale
  // snapshot from the caller's token.
  let metadata = user.user_metadata || {};
  try {
    const { data: fresh } = await admin.auth.admin.getUserById(user.id);
    if (fresh?.user?.user_metadata) metadata = fresh.user.user_metadata;
  } catch { /* fall back to the token snapshot */ }
  const previousPath = isOwnAvatarPath(metadata.avatar_path, user.id)
    ? metadata.avatar_path
    : null;

  if (request.method === 'DELETE') {
    // Clear the pointer first: the photo stops rendering even if
    // object cleanup fails and has to be retried.
    const { error: updateError } = await admin.auth.admin.updateUserById(
      user.id,
      { user_metadata: { ...metadata, avatar_path: null } }
    );
    if (updateError)
      return json({ error: 'Profile photo could not be removed. Please try again.' }, 500);
    try {
      await removeFolderObjects(admin, user.id);
    } catch (cleanupError) {
      if (bucketMissing(cleanupError)) return json({ removed: true }, 200);
      return json({ error: 'Profile photo could not be removed. Please try again.' }, 500);
    }
    return json({ removed: true }, 200);
  }

  // Reject oversize bodies before buffering them when the client
  // declares a length; the byte check below is the authority.
  const declaredLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > AVATAR_MAX_BYTES)
    return json({ error: 'Profile photo must be no larger than 2 MB.' }, 413);

  let bytes;
  try {
    bytes = new Uint8Array(await request.arrayBuffer());
  } catch {
    return json({ error: 'Choose a JPEG, PNG or WebP image.' }, 400);
  }
  const validation = validateAvatarImage(
    bytes,
    request.headers.get('content-type')
  );
  if (!validation.ok)
    return json({ error: validation.error }, bytes.length > AVATAR_MAX_BYTES ? 413 : 400);

  const path = `${user.id}/${crypto.randomUUID()}.${validation.extension}`;
  const { error: uploadError } = await admin.storage.from('avatars').upload(
    path,
    bytes,
    { contentType: validation.contentType, upsert: false, cacheControl: '300' }
  );
  if (uploadError) {
    if (bucketMissing(uploadError)) return storageUnavailable();
    return json({ error: 'Profile photo could not be saved. Please try again.' }, 500);
  }

  const { error: updateError } = await admin.auth.admin.updateUserById(
    user.id,
    { user_metadata: { ...metadata, avatar_path: path } }
  );
  if (updateError) {
    // Roll back the new object; the previous photo stays current.
    await admin.storage.from('avatars').remove([path]).catch(() => {});
    return json({ error: 'Profile photo could not be saved. Please try again.' }, 500);
  }

  // The new photo is live; delete the replaced object. A failure
  // here only leaves an orphan in the owner's folder, which the
  // next removal or account deletion cleans up, so it must not
  // fail the upload the user just saw succeed.
  if (previousPath && previousPath !== path) {
    await admin.storage.from('avatars').remove([previousPath]).catch(() => {});
  }

  // Hand back a signed URL so every surface can sync immediately;
  // the client can also mint its own through RLS on later loads.
  let avatarUrl = null;
  try {
    const { data: signed } = await admin.storage.from('avatars')
      .createSignedUrl(path, 3600);
    avatarUrl = signed?.signedUrl || null;
  } catch { /* client falls back to signing through RLS */ }

  return json({ avatarPath: path, avatarUrl }, 200);
}
