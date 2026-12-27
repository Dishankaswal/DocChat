// Server-side request guards for the Gemini function. These protect the
// free Gemini/Netlify quotas from oversized or abusive requests; the
// browser-side checks in src/utils/fileValidation.js are only UX.
export const MAX_CONTENTS = 50;
export const MAX_PARTS_PER_CONTENT = 10;
export const MAX_TOTAL_TEXT_CHARS = 800_000;
export const MAX_INLINE_DATA_CHARS = 6_000_000; // ~4.5 MB file, base64-encoded (Netlify request cap)
// Netlify functions reject bodies over ~6 MB at the platform; enforce a
// slightly lower cap ourselves so oversized requests get a JSON 413.
export const MAX_REQUEST_BYTES = 6 * 1024 * 1024;
export const MAX_DEMO_REQUEST_BYTES = 64 * 1024;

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
 * Validate the non-generation action (index-document).
 * Returns an error string, or null when the request is well-formed.
 * Ownership is still enforced by Row Level Security in Postgres; this
 * only rejects malformed or oversized input before any work is done.
 */
const BENCHMARK_VERSION_PATTERN = /^\d+\.\d+\.\d+$/;

/**
 * A benchmark marker opts a chat request into operator-only
 * evaluation. Its shape is deliberately narrow: exactly a version
 * string, nothing the client could use to steer generation.
 */
export function validateBenchmarkMarker(marker) {
  if (!marker || typeof marker !== 'object' || Array.isArray(marker)) {
    return 'Invalid benchmark marker';
  }
  const keys = Object.keys(marker);
  if (keys.length !== 1 || keys[0] !== 'version' ||
      typeof marker.version !== 'string' ||
      !BENCHMARK_VERSION_PATTERN.test(marker.version)) {
    return 'Invalid benchmark marker';
  }
  return null;
}

export function validateRagRequest(body) {
  if (!body || typeof body !== 'object') return 'Invalid request body';
  if (body.action === 'benchmark-authorize') {
    // Authorisation probe only: no question, documents or marker.
    return Object.keys(body).length === 1 ? null : 'Unsupported benchmark request';
  }
  if (body.benchmark !== undefined && body.action !== 'chat') {
    return 'Invalid benchmark marker';
  }
  if (body.action === 'chat') return validateChatRequest(body);
  if (body.action === 'analyze-document') return validateAnalyzeRequest(body);

  if (body.action === 'index-document') {
    if (!UUID_PATTERN.test(body.documentId || '')) {
      return 'Invalid document id';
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

/** True only when Postgres/PostgREST says the RAG table/function is absent. */
export function isRagNotConfigured(error) {
  if (!error) return false;
  return ['42P01', '42883', 'PGRST202', 'PGRST205'].includes(error.code || '');
}

export const MAX_QUESTION_CHARS = 2000;
export const MAX_HISTORY_TURNS = 10;
export const MAX_HISTORY_CHARS = 2000;
export const MAX_SELECTED_DOCUMENTS = 20;

/**
 * Logged-in chat: the client sends a question, selected document ids
 * and short history only. It cannot supply contents, a system prompt,
 * a model or generation config; the server builds the whole prompt.
 */
export function validateChatRequest(body) {
  if (body.contents !== undefined || body.systemInstruction !== undefined ||
      body.model !== undefined || body.config !== undefined) {
    return 'Unsupported chat request';
  }
  if (body.benchmark !== undefined) {
    const markerError = validateBenchmarkMarker(body.benchmark);
    if (markerError) return markerError;
  }
  if (typeof body.question !== 'string' || !body.question.trim()) {
    return 'Question is required';
  }
  if (body.question.length > MAX_QUESTION_CHARS) return 'Question is too long';
  if (!Array.isArray(body.documentIds) ||
      body.documentIds.length > MAX_SELECTED_DOCUMENTS ||
      !body.documentIds.every((id) => UUID_PATTERN.test(id || ''))) {
    return 'Invalid document selection';
  }
  if (body.history !== undefined) {
    if (!Array.isArray(body.history) || body.history.length > MAX_HISTORY_TURNS) {
      return 'Invalid chat history';
    }
    for (const turn of body.history) {
      if (!turn || !['user', 'assistant'].includes(turn.role) ||
          typeof turn.text !== 'string' ||
          turn.text.length > MAX_HISTORY_CHARS) {
        return 'Invalid chat history';
      }
    }
  }
  return null;
}

const ANALYZE_MIME_TYPES = new Set([
  'application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/gif',
  'text/plain', 'text/markdown', 'text/csv',
]);

/** Document analysis: server builds the extraction prompt. */
export function validateAnalyzeRequest(body) {
  if (body.contents !== undefined || body.systemInstruction !== undefined ||
      body.model !== undefined || body.config !== undefined) {
    return 'Unsupported analyze request';
  }
  if (typeof body.fileName !== 'string' || !body.fileName.trim() ||
      body.fileName.length > 255) return 'Invalid file name';
  if (!ANALYZE_MIME_TYPES.has(body.mimeType)) return 'Unsupported file type';
  const hasInline = typeof body.inlineData === 'string' && body.inlineData.length > 0;
  const hasText = typeof body.text === 'string' && body.text.length > 0;
  if (hasInline === hasText) return 'Provide exactly one of inlineData or text';
  if (hasInline && body.inlineData.length > MAX_INLINE_DATA_CHARS) {
    return 'Inline file is too large';
  }
  if (hasText && body.text.length > 200_000) return 'Text is too large';
  if (hasText && !body.mimeType.startsWith('text/')) return 'Text payload requires a text type';
  if (hasInline && body.mimeType.startsWith('text/')) return 'Inline payload requires a binary type';
  return null;
}

/**
 * Verify magic bytes so a renamed executable cannot pose as a PDF or
 * image. `bytes` is a Uint8Array of at least the first 12 bytes.
 */
export function matchesFileSignature(mimeType, bytes) {
  if (!bytes || bytes.length < 4) return false;
  const starts = (sig) => sig.every((b, i) => bytes[i] === b);
  switch (mimeType) {
    case 'application/pdf':
      return starts([0x25, 0x50, 0x44, 0x46]); // %PDF
    case 'image/png':
      return starts([0x89, 0x50, 0x4e, 0x47]);
    case 'image/jpeg':
      return starts([0xff, 0xd8, 0xff]);
    case 'image/gif':
      return starts([0x47, 0x49, 0x46, 0x38]); // GIF8
    case 'image/webp':
      return bytes.length >= 12 && starts([0x52, 0x49, 0x46, 0x46]) &&
        bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 &&
        bytes[11] === 0x50; // RIFF....WEBP
    default:
      return false;
  }
}
