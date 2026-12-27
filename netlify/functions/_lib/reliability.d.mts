// Declarations for reliability.mjs. The backend stays JavaScript;
// keep these in sync with the implementation.
export type ErrorClass =
  | 'quota'
  | 'upstream'
  | 'aborted'
  | 'validation'
  | 'database'
  | 'unknown';
export function errorClass(error: unknown): ErrorClass;
export function isRetryable(error: unknown): boolean;
export interface RetryOptions {
  retries?: number;
  baseMs?: number;
  sleepFn?: (ms: number) => Promise<unknown>;
  random?: () => number;
}
export function withRetry<T>(
  fn: (attempt: number) => Promise<T>,
  options?: RetryOptions
): Promise<T>;
export function logInvocation(fields: Record<string, unknown>): void;
