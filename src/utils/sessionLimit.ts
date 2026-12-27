// Client for the server-side 2-session limit
// (netlify/functions/session.mjs). The server is the authority:
// this module only transports actions and normalises results. It
// never decides locally whether a session counts, and it never
// sends a user id, session id or device label for the server to
// trust. The access token travels in the Authorization header via
// the injected `send` function (fetchFunction from authHeaders in
// the app, a stub in tests).
//
// Result shape for every action:
//   { status, code, sessions, maxSessions, activeCount, ... }
// status is one of active | blocked | revoked | released |
// expired | unregistered. A blocked result is data for the
// device-limit screen, not an exception. Transport and server
// failures throw SessionLimitError with a stable `code`; callers
// must fail closed on session_registry_unavailable (show a retry
// screen, do not enter the workspace).

import type {
  SessionAction,
  SessionLimitClient,
  SessionResult,
  SessionStatus,
} from '../types/session';

export interface SessionLimitErrorOptions {
  code?: string;
  status?: number;
}

export class SessionLimitError extends Error {
  code: string;
  status: number;

  constructor(message: string, { code = 'session_request_failed', status = 0 }: SessionLimitErrorOptions = {}) {
    super(message);
    this.name = 'SessionLimitError';
    this.code = code;
    this.status = status;
  }
}

const KNOWN_STATUSES: ReadonlySet<string> = new Set<SessionStatus>([
  'active',
  'blocked',
  'revoked',
  'released',
  'expired',
  'unregistered',
]);

export type SessionSend = (path: string, payload: unknown) => Promise<Response>;

export interface CreateSessionLimitOptions {
  send: SessionSend;
  path?: string;
}

interface SessionResponseBody {
  status?: unknown;
  code?: unknown;
  sessions?: unknown;
  maxSessions?: unknown;
  activeCount?: unknown;
  revokedCount?: unknown;
  authSessionsRevoked?: unknown;
  error?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function stringOr(value: unknown, fallback: string): string {
  return typeof value === 'string' && value ? value : fallback;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' ? value : null;
}

export function createSessionLimit({ send, path = '/.netlify/functions/session' }: CreateSessionLimitOptions): SessionLimitClient {
  if (typeof send !== 'function') {
    throw new TypeError('createSessionLimit requires a send function');
  }

  async function action(name: SessionAction, payload: Record<string, unknown> = {}): Promise<SessionResult> {
    let response: Response;
    try {
      response = await send(path, { action: name, ...payload });
    } catch {
      throw new SessionLimitError(
        'Could not reach the session service. Check your connection and retry.',
        { code: 'session_network_error' }
      );
    }
    const rawBody: unknown = await response.json().catch(() => ({}));
    const body: SessionResponseBody = isRecord(rawBody) ? rawBody : {};
    if (typeof body.status === 'string' && KNOWN_STATUSES.has(body.status)) {
      // Includes 403 device_limit / session_revoked: the caller
      // renders from this data instead of catching.
      return {
        status: body.status as SessionStatus,
        code: stringOr(body.code, 'ok'),
        sessions: Array.isArray(body.sessions)
          ? (body.sessions as SessionResult['sessions'])
          : [],
        maxSessions: typeof body.maxSessions === 'number' ? body.maxSessions : 2,
        activeCount: numberOrNull(body.activeCount),
        revokedCount: numberOrNull(body.revokedCount),
        authSessionsRevoked: numberOrNull(body.authSessionsRevoked),
        error: stringOr(body.error, ''),
      };
    }
    throw new SessionLimitError(
      stringOr(body.error, 'Session request failed. Please try again.'),
      { code: stringOr(body.code, 'session_request_failed'), status: response.status }
    );
  }

  return {
    // Call on INITIAL_SESSION and SIGNED_IN, and as the retry from
    // the device-limit screen. Idempotent for the same session:
    // reloads and token refreshes reuse the same server row.
    register: () => action('register'),
    heartbeat: () => action('heartbeat'),
    list: () => action('list'),
    // Call before supabase.auth.signOut({ scope: 'local' }) so the
    // slot frees immediately instead of at idle expiry. Best
    // effort at the call site: sign out even if this throws.
    release: () => action('release'),
    // Both require the account password; the server re-authenticates
    // before revoking. `handle` is the opaque id from a session
    // list entry, never a session id or token.
    revoke: (handle: string, password: string, captchaToken?: string) => action('revoke', { handle, password, ...(captchaToken ? { captchaToken } : {}) }),
    revokeOthers: (password: string, captchaToken?: string) => action('revoke-others', { password, ...(captchaToken ? { captchaToken } : {}) }),
  };
}

// Read the session_id claim from our own access token purely to
// deduplicate register calls in the UI (same session after a token
// refresh does not need re-registering). This value is untrusted
// display plumbing: it is never sent to the server, which derives
// the session from the verified token itself.
export function decodeOwnSessionId(accessToken: unknown): string | null {
  try {
    const payload = String(accessToken).split('.')[1];
    if (!payload) return null;
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(
      base64.length + ((4 - (base64.length % 4)) % 4),
      '='
    );
    const claims: unknown = JSON.parse(atob(padded));
    if (!isRecord(claims)) return null;
    return typeof claims.session_id === 'string' ? claims.session_id : null;
  } catch {
    return null;
  }
}

// Periodic heartbeat while the workspace is open, plus an immediate
// heartbeat when the tab becomes visible again. onStatus receives
// every normalised result; the app decides what to do (for example
// sign out locally when status becomes revoked, released or
// expired, or re-register when unregistered). A failed heartbeat
// (network, 503) is reported through onError and does not end the
// session locally: the server idle expiry is the backstop, and a
// transient failure must not log the user out.
export interface SessionHeartbeatOptions {
  client: Pick<SessionLimitClient, 'heartbeat'>;
  onStatus?: (result: SessionResult) => void;
  onError?: (error: unknown) => void;
  intervalMs?: number;
  doc?: {
    visibilityState: DocumentVisibilityState;
    addEventListener: (type: 'visibilitychange', listener: () => void) => void;
    removeEventListener: (type: 'visibilitychange', listener: () => void) => void;
  } | null;
}

export function startSessionHeartbeat({
  client,
  onStatus,
  onError,
  intervalMs = 5 * 60_000,
  doc = typeof document !== 'undefined' ? document : null,
}: SessionHeartbeatOptions): () => void {
  let stopped = false;
  let inFlight = false;

  const beat = async () => {
    if (stopped || inFlight) return;
    inFlight = true;
    try {
      const result = await client.heartbeat();
      if (!stopped) onStatus?.(result);
    } catch (error) {
      if (!stopped) onError?.(error);
    } finally {
      inFlight = false;
    }
  };

  const timer = setInterval(beat, intervalMs);
  const onVisibility = () => {
    if (doc?.visibilityState === 'visible') beat();
  };
  doc?.addEventListener?.('visibilitychange', onVisibility);

  return function stop(): void {
    stopped = true;
    clearInterval(timer);
    doc?.removeEventListener?.('visibilitychange', onVisibility);
  };
}

// --- Active-sessions list cache -------------------------------------
// The list endpoint is a Netlify function round trip plus an RPC, so
// opening Settings -> Account used to wait on it every time. Cache
// the last active result in memory only (never localStorage: device
// labels are account data), deduplicate concurrent requests, and let
// Settings prefetch on entry so the Account tab usually renders
// instantly, then revalidate in the background. The server remains
// the authority for the 2-device limit; a stale list can only affect
// display, and revoke still re-authenticates server-side.
export const SESSIONS_CACHE_FRESH_MS = 15000;
let sessionsCache: { result: SessionResult; at: number } | null = null;
let sessionsInflight: Promise<SessionResult> | null = null;
let sessionsGeneration = 0;

export function getCachedSessions(now: number = Date.now()): { result: SessionResult; fresh: boolean } | null {
  if (!sessionsCache) return null;
  return { result: sessionsCache.result, fresh: now - sessionsCache.at < SESSIONS_CACHE_FRESH_MS };
}

export function invalidateSessionsCache(): void {
  sessionsGeneration += 1;
  sessionsCache = null;
  sessionsInflight = null;
}

export function prefetchSessions(
  client: Pick<SessionLimitClient, 'list'> | null | undefined,
  { force = false }: { force?: boolean } = {}
): Promise<SessionResult> {
  if (!client || typeof client.list !== 'function') return Promise.reject(new SessionLimitError('Session service unavailable.'));
  if (!force) {
    const cached = getCachedSessions();
    if (cached?.fresh) return Promise.resolve(cached.result);
  }
  if (sessionsInflight) return sessionsInflight;
  const generation = sessionsGeneration;
  sessionsInflight = client.list()
    .then((result) => {
      if (generation === sessionsGeneration && result.status === 'active') {
        sessionsCache = { result, at: Date.now() };
      }
      return result;
    })
    .finally(() => {
      if (generation === sessionsGeneration) sessionsInflight = null;
    });
  return sessionsInflight;
}
