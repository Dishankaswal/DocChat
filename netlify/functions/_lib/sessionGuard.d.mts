// Declarations for sessionGuard.mjs. The backend stays JavaScript;
// keep these in sync with the implementation.
export type SessionCheckResult =
  | { ok: true }
  | { ok: false; status: number; code: string; error: string };
export interface SessionRpcClient {
  rpc: (
    fn: 'session_is_active'
  ) => Promise<{ data: unknown; error: unknown }>;
}
export function requireActiveSession(
  supabaseAsUser: SessionRpcClient
): Promise<SessionCheckResult>;
