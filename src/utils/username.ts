// Username is the account profile name shown in Settings, the
// sidebar and the account popover. It is stored in Supabase user
// metadata, which only the signed-in user can update for their
// own account. Validation is deliberately narrow: this value is
// rendered as plain text everywhere, and rejecting markup, control
// characters and impersonation-style punctuation up front keeps a
// bad value from ever being persisted.
export const USERNAME_MIN_LENGTH = 2;
export const USERNAME_MAX_LENGTH = 40;

const USERNAME_PATTERN = /^[\p{L}\p{N}]+(?:[ ._-][\p{L}\p{N}]+)*$/u;

export function normalizeUsername(value: unknown): string {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
}

export interface UsernameValidation {
  username: string;
  error: string;
}

export function validateUsername(value: unknown): UsernameValidation {
  const username = normalizeUsername(value);
  if (username.length < USERNAME_MIN_LENGTH) {
    return { username, error: `Username must be at least ${USERNAME_MIN_LENGTH} characters.` };
  }
  if (username.length > USERNAME_MAX_LENGTH) {
    return { username, error: `Username must be ${USERNAME_MAX_LENGTH} characters or fewer.` };
  }
  if (!USERNAME_PATTERN.test(username)) {
    return {
      username,
      error: 'Use letters, numbers, spaces, dots, hyphens or underscores, starting and ending with a letter or number.',
    };
  }
  return { username, error: '' };
}
