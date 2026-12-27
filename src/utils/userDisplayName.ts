import type { DisplayUser } from '../types/domain';

function clean(value: unknown): string {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
}

function formatEmailPrefix(email: unknown): string {
  const prefix = clean(email).split('@')[0] || '';
  const words = prefix
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .split(/[._-]+/)
    .map((word) => word.replace(/\d+$/g, ''))
    .filter(Boolean);
  if (!words.length) return 'DocChat user';
  return words
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export function userDisplayName(user: DisplayUser | null | undefined): string {
  const metadata = user?.user_metadata || user?.metadata || {};
  // An explicitly saved username is the profile name the user
  // chose in Settings, so it wins over the sign-up name and is
  // what the sidebar, popover and Settings all display.
  const username = clean(metadata.username);
  if (username) return username;
  const fullName = clean(metadata.full_name) || clean(metadata.name);
  if (fullName) return fullName;
  const firstLast = [clean(metadata.first_name), clean(metadata.last_name)]
    .filter(Boolean)
    .join(' ');
  if (firstLast) return firstLast;
  return formatEmailPrefix(user?.email);
}
