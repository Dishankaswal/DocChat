// Server-side request guards for the Gemini function. These protect the
// free Gemini/Netlify quotas from oversized or abusive requests; the
// browser-side checks in src/utils/fileValidation.js are only UX.
export const MAX_CONTENTS = 50;
export const MAX_PARTS_PER_CONTENT = 10;
export const MAX_TOTAL_TEXT_CHARS = 800_000;
export const MAX_INLINE_DATA_CHARS = 14_000_000; // ~10 MB file, base64-encoded
export const MAX_REQUEST_BYTES = 16 * 1024 * 1024;

const ALLOWED_INLINE_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

export function validateContents(contents) {
  if (!Array.isArray(contents) || contents.length === 0) {
    return 'Invalid request contents';
  }
  if (contents.length > MAX_CONTENTS) {
    return 'Too many messages in one request';
  }

  let totalTextChars = 0;

  for (const content of contents) {
    if (!content || !['user', 'model'].includes(content.role)) {
      return 'Invalid message role';
    }
    if (
      !Array.isArray(content.parts) ||
      content.parts.length === 0 ||
      content.parts.length > MAX_PARTS_PER_CONTENT
    ) {
      return 'Invalid message parts';
    }

    for (const part of content.parts) {
      if (typeof part?.text === 'string') {
        totalTextChars += part.text.length;
        if (totalTextChars > MAX_TOTAL_TEXT_CHARS) {
          return 'Request text is too large';
        }
      } else if (part?.inlineData) {
        const { mimeType, data } = part.inlineData;
        if (!ALLOWED_INLINE_MIME_TYPES.has(mimeType)) {
          return 'Unsupported inline file type';
        }
        if (typeof data !== 'string' || data.length > MAX_INLINE_DATA_CHARS) {
          return 'Inline file is too large';
        }
      } else {
        return 'Unsupported message part';
      }
    }
  }

  return null;
}

/**
 * Best-effort in-memory rate limiter. Serverless instances are ephemeral,
 * so this blunts bursts rather than guaranteeing a quota; durable limiting
 * would need a database counter (planned, still free-tier friendly).
 */
export function createRateLimiter({ limit = 20, windowMs = 60_000 } = {}) {
  const hits = new Map();

  return {
    check(key, now = Date.now()) {
      const recent = (hits.get(key) || []).filter(
        (time) => now - time < windowMs
      );
      if (recent.length >= limit) {
        hits.set(key, recent);
        return {
          allowed: false,
          retryAfterSeconds: Math.max(
            1,
            Math.ceil((windowMs - (now - recent[0])) / 1000)
          ),
        };
      }
      recent.push(now);
      hits.set(key, recent);
      return { allowed: true, retryAfterSeconds: 0 };
    },
  };
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Validate the non-generation actions (index-document / retrieve).
 * Returns an error string, or null when the request is well-formed.
 * Ownership is still enforced by Row Level Security in Postgres; this
 * only rejects malformed or oversized input before any work is done.
 */
export function validateRagRequest(body) {
  if (!body || typeof body !== 'object') return 'Invalid request body';

  if (body.action === 'index-document') {
    if (!UUID_PATTERN.test(body.documentId || '')) {
      return 'Invalid document id';
    }
    return null;
  }

  if (body.action === 'retrieve') {
    if (typeof body.query !== 'string' || !body.query.trim()) {
      return 'Query is required';
    }
    if (body.query.length > 2000) return 'Query is too long';
    if (
      !Array.isArray(body.documentIds) ||
      body.documentIds.length === 0 ||
      body.documentIds.length > 20 ||
      !body.documentIds.every((id) => UUID_PATTERN.test(id || ''))
    ) {
      return 'Invalid document selection';
    }
    if (
      body.limit !== undefined &&
      (!Number.isInteger(body.limit) || body.limit < 1 || body.limit > 20)
    ) {
      return 'Invalid result limit';
    }
    return null;
  }

  return 'Unsupported action';
}

export const MAX_DEMO_QUESTION_CHARS = 500;
export const MAX_DEMO_HISTORY = 4;

/**
 * Validate the unauthenticated guided-demo action. The demo endpoint
 * must never become a free general-purpose Gemini proxy, so the shape
 * is deliberately narrow: one short question plus a few short history
 * turns, no contents/files/model options. The server builds the whole
 * prompt itself from the built-in sample lease.
 */
export function validateDemoRequest(body) {
  if (!body || typeof body !== 'object') return 'Invalid request body';
  if (body.contents !== undefined || body.documentId !== undefined) {
    return 'Unsupported demo request';
  }
  if (typeof body.question !== 'string' || !body.question.trim()) {
    return 'Question is required';
  }
  if (body.question.length > MAX_DEMO_QUESTION_CHARS) {
    return 'Question is too long';
  }
  if (body.history !== undefined) {
    if (!Array.isArray(body.history) || body.history.length > MAX_DEMO_HISTORY) {
      return 'Invalid demo history';
    }
    for (const turn of body.history) {
      if (
        !turn ||
        !['user', 'assistant'].includes(turn.role) ||
        typeof turn.text !== 'string' ||
        turn.text.length > MAX_DEMO_QUESTION_CHARS
      ) {
        return 'Invalid demo history';
      }
    }
  }
  return null;
}

/** True when Postgres/PostgREST says the RAG table or function is absent. */
export function isRagNotConfigured(error) {
  if (!error) return false;
  const code = error.code || '';
  const message = `${error.message || ''}`.toLowerCase();
  return (
    code === '42P01' || // undefined_table
    code === '42883' || // undefined_function
    code === 'PGRST202' || // function not found in schema cache
    code === 'PGRST205' || // table not found in schema cache
    message.includes('document_chunks') ||
    message.includes('match_document_chunks')
  );
}
