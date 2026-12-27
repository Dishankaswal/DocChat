// Server-side benchmark operator allowlist. Benchmark runs spend the
// same AI quota as chat and exist for evaluation, not for general
// users, so access is restricted to operators named in server
// environment variables. Fail closed: with neither variable set,
// nobody is authorised. Values are never logged or returned.

function parseList(value) {
  return new Set(
    String(value || '')
      .split(',')
      .map((entry) => entry.trim().toLowerCase())
      .filter(Boolean)
  );
}

/**
 * True only when the authenticated user matches the operator
 * allowlist by email (case-insensitive) or user ID.
 */
export function isBenchmarkOperator(user, env = process.env) {
  if (!user) return false;
  const emails = parseList(env.BENCHMARK_OPERATOR_EMAILS);
  const userIds = parseList(env.BENCHMARK_OPERATOR_USER_IDS);
  if (emails.size === 0 && userIds.size === 0) return false;
  if (user.email && emails.has(String(user.email).trim().toLowerCase())) {
    return true;
  }
  if (user.id && userIds.has(String(user.id).trim().toLowerCase())) {
    return true;
  }
  return false;
}
