// Declarations for avatarImage.mjs. The backend stays JavaScript;
// keep these in sync with the implementation.
export const AVATAR_MAX_BYTES: number;
export const AVATAR_TYPES: Record<string, string>;
export type AvatarValidation =
  | {
      ok: true;
      contentType: string;
      extension: string;
      width: number;
      height: number;
    }
  | { ok: false; error: string };
export function validateAvatarImage(
  bytes: Uint8Array,
  declaredContentType: string | null | undefined
): AvatarValidation;
export function isOwnAvatarPath(path: unknown, userId: string): boolean;
