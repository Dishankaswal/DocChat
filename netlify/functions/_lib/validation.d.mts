// Declarations for validation.mjs. The backend stays JavaScript;
// keep these in sync with the implementation. Validators return an
// error string, or null when the request is well-formed.
export const MAX_CONTENTS: number;
export const MAX_PARTS_PER_CONTENT: number;
export const MAX_TOTAL_TEXT_CHARS: number;
export const MAX_INLINE_DATA_CHARS: number;
export const MAX_REQUEST_BYTES: number;
export const MAX_DEMO_REQUEST_BYTES: number;
export const MAX_DEMO_QUESTION_CHARS: number;
export const MAX_DEMO_HISTORY: number;
export const MAX_QUESTION_CHARS: number;
export const MAX_HISTORY_TURNS: number;
export const MAX_HISTORY_CHARS: number;
export const MAX_SELECTED_DOCUMENTS: number;
export function validateContents(contents: unknown): string | null;
export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}
export function createRateLimiter(options?: {
  limit?: number;
  windowMs?: number;
}): { check: (key: string, now?: number) => RateLimitResult };
export function validateBenchmarkMarker(marker: unknown): string | null;
export function validateRagRequest(body: unknown): string | null;
export function validateDemoRequest(body: unknown): string | null;
export function isRagNotConfigured(error: unknown): boolean;
export function validateChatRequest(body: Record<string, unknown>): string | null;
export function validateAnalyzeRequest(body: Record<string, unknown>): string | null;
export function matchesFileSignature(
  mimeType: string,
  bytes: Uint8Array | null | undefined
): boolean;
