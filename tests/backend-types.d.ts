// Typed declarations for the JavaScript Netlify Function entry
// points, which stay JavaScript. These live outside
// netlify/functions/ because Netlify treats files in that
// directory as deployable functions. Keep them in sync with the
// implementations; backend behaviour tests guard the contract.
declare module '*/netlify/functions/gemini.mjs' {
  export default function handler(request: Request): Promise<Response>;
}
declare module '*/netlify/functions/delete-account.mjs' {
  export function deletionConfigured(
    env?: Record<string, string | undefined>
  ): boolean;
  export default function handler(request: Request): Promise<Response>;
}
declare module '*/netlify/functions/session.mjs' {
  export function deviceLabelFromUserAgent(userAgent?: string): string;
  export function decodeVerifiedClaims(
    token: string
  ): Record<string, unknown> | null;
  export default function handler(request: Request): Promise<Response>;
}
declare module '*/netlify/functions/avatar.mjs' {
  export default function handler(request: Request): Promise<Response>;
}
