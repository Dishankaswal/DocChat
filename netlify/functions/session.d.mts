// Declarations for session.mjs. The backend stays JavaScript; keep
// these in sync with the implementation.
export function deviceLabelFromUserAgent(userAgent?: string): string;
export function decodeVerifiedClaims(
  token: string
): Record<string, unknown> | null;
export default function handler(request: Request): Promise<Response>;
