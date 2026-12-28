// Declarations for reauthError.mjs. The backend stays JavaScript;
// keep these in sync with the implementation.
export interface ReauthClassification {
  kind: 'captcha' | 'invalid_credentials' | 'rate_limited' | 'unavailable';
  status: number;
  code: string;
  error: string;
  countAttempt: boolean;
}
export function classifyReauthError(error: unknown): ReauthClassification;
export function logReauthFailure(
  scope: string,
  error: unknown,
  classified: ReauthClassification
): void;
