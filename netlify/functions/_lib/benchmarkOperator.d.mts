// Declarations for benchmarkOperator.mjs. The backend stays
// JavaScript; keep these in sync with the implementation.
export function isBenchmarkOperator(
  user: { id?: string; email?: string | null } | null | undefined,
  env?: Record<string, string | undefined>
): boolean;
