function clean(value) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
}

function formatEmailPrefix(email) {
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

export function userDisplayName(user) {
  const metadata = user?.user_metadata || user?.metadata || {};
  const fullName = clean(metadata.full_name) || clean(metadata.name);
  if (fullName) return fullName;
  const firstLast = [clean(metadata.first_name), clean(metadata.last_name)]
    .filter(Boolean)
    .join(' ');
  if (firstLast) return firstLast;
  return formatEmailPrefix(user?.email);
}
