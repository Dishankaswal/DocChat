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
