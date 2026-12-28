// Classify a Supabase password re-authentication error by its
// stable error code, never by message text alone. Only a genuine
// invalid-credentials result may be reported as a wrong password:
// CAPTCHA rejection, rate limiting and upstream failures were
// previously masked as "Password confirmation failed", which sent
// users chasing a correct password and counted non-password
// failures toward the local attempt lockout.
export function classifyReauthError(error) {
  const code = typeof error?.code === 'string' ? error.code : '';
  const status = typeof error?.status === 'number' ? error.status : 0;
  if (code === 'captcha_failed' || /captcha/i.test(code)) {
    return {
      kind: 'captcha',
      status: 401,
      code: 'captcha_failed',
      error: 'Complete the verification below and try again.',
      countAttempt: false,
    };
  }
  if (code === 'invalid_credentials') {
    return {
      kind: 'invalid_credentials',
      status: 401,
      code: 'password_confirmation_failed',
      error: 'Password confirmation failed.',
      countAttempt: true,
    };
  }
  if (code === 'over_request_rate_limit' || status === 429) {
    return {
      kind: 'rate_limited',
      status: 429,
      code: 'reauth_rate_limited',
      error: 'Too many attempts. Wait a few minutes and try again.',
      countAttempt: false,
    };
  }
  return {
    kind: 'unavailable',
    status: 503,
    code: 'reauth_unavailable',
    error: 'Password confirmation is temporarily unavailable. Please try again.',
    countAttempt: false,
  };
}

// Redacted structured log line: upstream code/status only, never
// the password, CAPTCHA token, email or user id.
export function logReauthFailure(scope, error, classified) {
  console.error(JSON.stringify({
    event: 'reauth_failed',
    scope,
    kind: classified.kind,
    upstreamCode: typeof error?.code === 'string' ? error.code : null,
    upstreamStatus: typeof error?.status === 'number' ? error.status : null,
  }));
}
