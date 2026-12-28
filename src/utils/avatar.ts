// Profile picture rules shared by the Settings UI and the auth
// repository. The server re-validates everything (content included)
// in netlify/functions/avatar.mjs; these checks exist so the user
// gets an immediate, specific error before any upload starts.
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
export const AVATAR_ACCEPT = 'image/jpeg,image/png,image/webp';
export const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export function validateAvatarFile(file: File): string {
  if (!AVATAR_TYPES.includes(file.type)) {
    return 'Choose a JPEG, PNG or WebP image.';
  }
  if (file.size === 0) {
    return 'Choose a JPEG, PNG or WebP image.';
  }
  if (file.size > AVATAR_MAX_BYTES) {
    return 'Profile photo must be no larger than 2 MB.';
  }
  return '';
}

// A stored avatar_path is only trusted when it points inside the
// owner's own folder with the exact shape the avatar function
// writes, mirroring isOwnAvatarPath on the server. Anything else
// (tampered metadata, a future format) falls back to the OAuth
// picture or initials instead of signing an arbitrary object.
export function ownAvatarPath(value: unknown, userId: string): string | null {
  if (typeof value !== 'string' || !userId) return null;
  const pattern = new RegExp(
    `^${userId}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(jpg|png|webp)$`
  );
  return pattern.test(value) ? value : null;
}

export interface AvatarChange {
  // Null after removal; the signed URL may be null when the server
  // could not mint one, in which case the client signs via RLS.
  avatarPath: string | null;
  avatarUrl: string | null;
}
