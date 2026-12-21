// Retry + structured logging helpers. Logs never contain prompts,
// document text, tokens or API keys: only ids, action, status,
// latency, usage counts and an error class.

export function errorClass(error) {
  const status = error?.status || error?.code;
  const message = `${error?.message || error || ''}`.toLowerCase();
  if (status === 429 || message.includes('quota') || message.includes('rate')) {
    return 'quota';
  }
  if (status === 503 || status === 500 || message.includes('unavailable')) {
    return 'upstream';
  }
  if (message.includes('abort')) return 'aborted';
  if (message.includes('invalid') || message.includes('validation')) {
    return 'validation';
  }
  if (message.includes('supabase') || message.includes('postgres') ||
      message.includes('pgrst') || /^[0-9a-z]{5}$/.test(`${status || ''}`)) {
    return 'database';
  }
  return 'unknown';
}

export function isRetryable(error) {
  const status = error?.status || error?.code;
  return status === 429 || status === 503 ||
    /quota|rate limit|unavailable|overloaded/i.test(error?.message || '');
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Retry an async operation at most `retries` times with exponential
 * backoff and jitter, only for transient upstream failures. Used
 * before the first streamed byte; never mid-stream.
 */
export async function withRetry(fn, { retries = 2, baseMs = 250, sleepFn = sleep, random = Math.random } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await fn(attempt);
    } catch (error) {
      lastError = error;
      if (attempt === retries || !isRetryable(error)) throw error;
      await sleepFn(baseMs * 2 ** attempt + Math.floor(random() * 100));
    }
  }
  throw lastError;
}

export function logInvocation(fields) {
  console.log(JSON.stringify({ service: 'docchat-gemini', ...fields }));
}
