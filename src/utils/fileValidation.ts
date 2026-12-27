// Upload limits are deliberately conservative so DocChat stays comfortably
// inside the Supabase and Netlify free tiers (500 MB database, small
// serverless request payloads) instead of relying on paid storage/egress.
// Netlify functions cap request bodies at ~6 MB; base64 inflates by
// ~33%, so 4 MB is the honest upload cap until originals move to
// Supabase Storage (planned). Larger files get a clear error here
// instead of a platform failure mid-upload.
export const MAX_FILE_BYTES = 4 * 1024 * 1024; // 4 MB (PDF/images)
export const MAX_TEXT_FILE_BYTES = 1024 * 1024; // 1 MB (plain text)
export const MAX_STORED_TEXT_CHARS = 200_000;

export const ACCEPTED_FILE_TYPES =
  '.pdf,.txt,.md,.csv,image/png,image/jpeg,image/webp,image/gif';

export type FileKind = 'pdf' | 'image' | 'text';

interface AllowedType {
  kind: FileKind;
  mimeTypes: string[];
}

const ALLOWED_TYPES: Record<string, AllowedType> = {
  pdf: { kind: 'pdf', mimeTypes: ['application/pdf'] },
  png: { kind: 'image', mimeTypes: ['image/png'] },
  jpg: { kind: 'image', mimeTypes: ['image/jpeg'] },
  jpeg: { kind: 'image', mimeTypes: ['image/jpeg'] },
  webp: { kind: 'image', mimeTypes: ['image/webp'] },
  gif: { kind: 'image', mimeTypes: ['image/gif'] },
  txt: { kind: 'text', mimeTypes: ['text/plain', ''] },
  md: { kind: 'text', mimeTypes: ['text/markdown', 'text/plain', ''] },
  csv: { kind: 'text', mimeTypes: ['text/csv', 'text/plain', ''] },
};

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Validate a browser File (or a { name, type, size } look-alike in tests).
 * DOC/DOCX are rejected: DocChat has no Word parser, so accepting them
 * previously sent binary data to the model as if it were plain text.
 */
export interface FileLike {
  name?: string;
  type?: string;
  size?: number;
}

export type FileValidation =
  | { ok: true; kind: FileKind }
  | { ok: false; error: string };

export function validateFile(file: FileLike | null | undefined): FileValidation {
  if (!file) return { ok: false, error: 'Please select a file.' };
  if (!file.size) return { ok: false, error: 'That file is empty.' };

  const extension = file.name?.split('.').pop()?.toLowerCase();
  const allowed = extension ? ALLOWED_TYPES[extension] : undefined;

  if (!allowed || !allowed.mimeTypes.includes(file.type || '')) {
    return {
      ok: false,
      error:
        'Unsupported file type. Please upload a PDF, PNG, JPEG, WebP, GIF, TXT, MD or CSV file.',
    };
  }

  const limit = allowed.kind === 'text' ? MAX_TEXT_FILE_BYTES : MAX_FILE_BYTES;
  if (file.size > limit) {
    return {
      ok: false,
      error: `That file is ${formatBytes(file.size)}. The limit is ${formatBytes(limit)} to stay within free-tier storage and request limits.`,
    };
  }

  return { ok: true, kind: allowed.kind };
}

/** Cap text stored in Postgres so one document cannot bloat the free DB. */
export function truncateStoredText(
  text: string | null | undefined,
  maxChars: number = MAX_STORED_TEXT_CHARS
): string {
  if (!text || text.length <= maxChars) return text || '';
  return `${text.slice(0, maxChars)}\n\n[Truncated by DocChat to protect free-tier database storage.]`;
}
