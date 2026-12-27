// Session-limit contract, transcribed from the normalised result
// documented in utils/sessionLimit. A blocked result is data for
// the device-limit screen, not an exception.
export type SessionStatus =
  | 'active'
  | 'blocked'
  | 'revoked'
  | 'released'
  | 'expired'
  | 'unregistered';

export type SessionAction =
  | 'register'
  | 'heartbeat'
  | 'list'
  | 'release'
  | 'revoke'
  | 'revoke-others';

export interface SessionListEntry {
  handle: string;
  status: string;
  deviceLabel?: string;
  createdAt?: string;
  lastSeenAt?: string;
  isCurrent?: boolean;
  [key: string]: unknown;
}

export interface SessionResult {
  status: SessionStatus;
  code: string;
  sessions: SessionListEntry[];
  maxSessions: number;
  activeCount: number | null;
  revokedCount: number | null;
  authSessionsRevoked: number | null;
  error: string;
}

export interface SessionLimitClient {
  register: () => Promise<SessionResult>;
  heartbeat: () => Promise<SessionResult>;
  list: () => Promise<SessionResult>;
  release: () => Promise<SessionResult>;
  revoke: (handle: string, password: string, captchaToken?: string) => Promise<SessionResult>;
  revokeOthers: (password: string, captchaToken?: string) => Promise<SessionResult>;
}
