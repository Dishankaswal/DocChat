// Extract a displayable message from an unknown thrown value
// without changing the strings callers already show. Later
// migration phases use this at strict catch sites instead of
// reading .message off an unknown.
export function errorMessage(error: unknown, fallback = ''): string {
  if (error instanceof Error) return error.message || fallback;
  if (error && typeof error === 'object') {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  if (typeof error === 'string' && error) return error;
  return fallback;
}
