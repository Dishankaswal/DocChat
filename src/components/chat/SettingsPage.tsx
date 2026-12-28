// Phase 4 Settings page. Plain React implementation of the shadcn/ui
// Tabs, Radio Group, Avatar, Alert Dialog, Button, Separator and Input
// patterns with Lucide-style inline outline icons, matching the rest
// of DocChat (no Tailwind/shadcn stack, no extra dependency). Theme
// state is the shared global preference in utils/theme; sign out and
// account deletion call the existing auth operations.
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type MouseEvent, type ReactElement, type RefObject } from 'react';
import type { ThemePreference } from '../../types/domain';
import type { SessionLimitClient, SessionListEntry, SessionResult } from '../../types/session';
import { errorMessage } from '../../utils/errorMessage';
import { authRepository } from '../../data/authRepository';
import { docChatRepository } from '../../data/docchatRepository';
import {
  THEME_CHANGE_EVENT,
  setThemePreference,
  storedThemePreference,
} from '../../utils/theme';
import { fetchFunction } from '../../utils/authHeaders';
import { USERNAME_MAX_LENGTH, normalizeUsername, validateUsername } from '../../utils/username';
import {
  AVATAR_ACCEPT,
  validateAvatarFile,
  type AvatarChange,
} from '../../utils/avatar';
import { createSessionLimit, getCachedSessions, prefetchSessions, invalidateSessionsCache } from '../../utils/sessionLimit';
import { formatSessionWhen } from '../DeviceLimit';
import Turnstile, { TURNSTILE_SITE_KEY } from '../Turnstile';

// Server-side 2-session limit client (see utils/sessionLimit).
const defaultSessionClient = createSessionLimit({ send: fetchFunction });

const iconProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const;

const ICONS = {
  settings: (
    <svg {...iconProps} data-icon="settings"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.9 2.9l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.2a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.9-2.9l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.2a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.9-2.9l.1.1a1.7 1.7 0 0 0 1.9.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.2a1.7 1.7 0 0 0 1 1.5h0a1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.9 2.9l-.1.1a1.7 1.7 0 0 0-.3 1.9v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.2a1.7 1.7 0 0 0-1.4 1z" /></svg>
  ),
  userRound: (
    <svg {...iconProps} data-icon="user-round"><circle cx="12" cy="8" r="5" /><path d="M20 21a8 8 0 0 0-16 0" /></svg>
  ),
  shield: (
    <svg {...iconProps} data-icon="shield"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /></svg>
  ),
  sun: (
    <svg {...iconProps} data-icon="sun"><circle cx="12" cy="12" r="4" /><path d="M12 2v2" /><path d="M12 20v2" /><path d="m4.93 4.93 1.41 1.41" /><path d="m17.66 17.66 1.41 1.41" /><path d="M2 12h2" /><path d="M20 12h2" /><path d="m6.34 17.66-1.41 1.41" /><path d="m19.07 4.93-1.41 1.41" /></svg>
  ),
  moon: (
    <svg {...iconProps} data-icon="moon"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /></svg>
  ),
  monitor: (
    <svg {...iconProps} data-icon="monitor"><rect width="20" height="14" x="2" y="3" rx="2" /><path d="M8 21h8" /><path d="M12 17v4" /></svg>
  ),
  smartphone: (
    <svg {...iconProps} data-icon="smartphone"><rect width="14" height="20" x="5" y="2" rx="2" ry="2" /><path d="M12 18h.01" /></svg>
  ),
  circleCheck: (
    <svg {...iconProps} data-icon="circle-check"><circle cx="12" cy="12" r="10" /><path d="m9 12 2 2 4-4" /></svg>
  ),
  logOut: (
    <svg {...iconProps} data-icon="log-out"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></svg>
  ),
  triangleAlert: (
    <svg {...iconProps} data-icon="triangle-alert"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg>
  ),
  trash: (
    <svg {...iconProps} data-icon="trash-2"><path d="M3 6h18" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /><path d="M10 11v6M14 11v6" /></svg>
  ),
  x: (
    <svg {...iconProps} data-icon="x"><path d="M18 6 6 18M6 6l12 12" /></svg>
  ),
  camera: (
    <svg {...iconProps} data-icon="camera"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" /><circle cx="12" cy="13" r="3" /></svg>
  ),
  loader: (
    <svg {...iconProps} data-icon="loader-circle" className="settings-spinner"><path d="M21 12a9 9 0 1 1-6.219-8.56" /></svg>
  ),
};

export type SettingsTabId = 'general' | 'account' | 'data';

const TABS: { id: SettingsTabId; label: string; icon: ReactElement }[] = [
  { id: 'general', label: 'General', icon: ICONS.settings },
  { id: 'account', label: 'Account', icon: ICONS.userRound },
  { id: 'data', label: 'Data & privacy', icon: ICONS.shield },
];

const APPEARANCES: { value: ThemePreference; label: string; icon: ReactElement }[] = [
  { value: 'light', label: 'Light', icon: ICONS.sun },
  { value: 'dark', label: 'Dark', icon: ICONS.moon },
  { value: 'system', label: 'System', icon: ICONS.monitor },
];

function isSettingsTabId(value: string): value is SettingsTabId {
  return TABS.some((tab) => tab.id === value);
}

type PendingRevoke =
  | { type: 'one'; session: SessionListEntry; trigger: HTMLElement }
  | { type: 'all'; count: number; trigger: HTMLElement };

function isSessionNotActive(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const { code, status } = error as { code?: unknown; status?: unknown };
  return code === 'session_not_active' || status === 403;
}

// Miniature DocChat workspace drawn with CSS: sidebar with logo and
// navigation lines, main area with a message and a composer with a
// blue send button.
function ThemePreview({ variant }: { variant: ThemePreference }) {
  const pane = (mode: 'light' | 'dark') => (
    <span className={`settings-preview-pane preview-${mode}`}>
      <span className="settings-preview-sidebar">
        <span className="settings-preview-logo" />
        <span className="settings-preview-line wide" />
        <span className="settings-preview-line" />
        <span className="settings-preview-line" />
      </span>
      <span className="settings-preview-main">
        <span className="settings-preview-message" />
        <span className="settings-preview-message short" />
        <span className="settings-preview-composer">
          <span className="settings-preview-send" />
        </span>
      </span>
    </span>
  );
  if (variant === 'system') {
    return (
      <span className="settings-preview settings-preview-system" aria-hidden="true">
        {pane('light')}
        {pane('dark')}
      </span>
    );
  }
  return (
    <span className="settings-preview" aria-hidden="true">
      {pane(variant)}
    </span>
  );
}

function AppearanceSection() {
  const [preference, setPreference] = useState(() => storedThemePreference());
  const cardRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // Stay in sync when the sidebar toggle changes the shared
  // preference. Light is the first-visit default; System follows
  // the operating system until another option is chosen.
  useEffect(() => {
    const sync = () => setPreference(storedThemePreference());
    window.addEventListener(THEME_CHANGE_EVENT, sync);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, sync);
  }, []);

  const choose = (value: ThemePreference) => setPreference(setThemePreference(value));

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % APPEARANCES.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index + APPEARANCES.length - 1) % APPEARANCES.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = APPEARANCES.length - 1;
    if (next === null) return;
    event.preventDefault();
    choose(APPEARANCES[next]?.value ?? 'light');
    cardRefs.current[next]?.focus();
  };

  return (
    <section aria-labelledby="settings-appearance-heading">
      <h2 id="settings-appearance-heading" className="settings-section-heading">Appearance</h2>
      <p className="settings-section-desc">Choose how DocChat looks on your device.</p>
      <div className="settings-appearance-cards" role="radiogroup" aria-label="Appearance">
        {APPEARANCES.map((option, index) => {
          const selected = preference === option.value;
          return (
            <button
              key={option.value}
              ref={(el) => { cardRefs.current[index] = el; }}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={`${option.label} appearance`}
              tabIndex={selected ? 0 : -1}
              className={`settings-appearance-card${selected ? ' selected' : ''}`}
              onClick={() => choose(option.value)}
              onKeyDown={(event) => onKeyDown(event, index)}
            >
              <ThemePreview variant={option.value} />
              <span className="settings-appearance-label">
                <span className="settings-icon" aria-hidden="true">{option.icon}</span>
                {option.label}
                <span
                  className={`settings-appearance-check${selected ? '' : ' settings-appearance-check-hidden'}`}
                  aria-hidden="true"
                >
                  {ICONS.circleCheck}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      <div className="settings-separator" role="separator" />
      <div className="settings-row">
        <div>
          <p className="settings-row-label">Application language</p>
          <p className="settings-row-desc">Display language used in DocChat.</p>
        </div>
        <span className="settings-row-value">English</span>
      </div>
    </section>
  );
}

// Split the server-provided "Browser on OS" device label for
// display. Labels without that shape (for example "Unknown
// device") stay whole, with no invented browser or OS.
export function parseDeviceLabel(deviceLabel: string | undefined = ''): { label: string; browser: string; os: string } {
  const label = String(deviceLabel || '').trim() || 'Unknown device';
  const match = label.match(/^(.+?)\s+on\s+(.+)$/i);
  if (!match) return { label, browser: '', os: '' };
  return { label, browser: (match[1] || '').trim(), os: (match[2] || '').trim() };
}

// One identification line per fact, omitting anything the server
// did not provide instead of guessing.
function sessionMeta(session: SessionListEntry): string[] {
  const { browser, os } = parseDeviceLabel(session.deviceLabel);
  const signedIn = formatSessionWhen(session.createdAt);
  const lastActive = formatSessionWhen(session.lastSeenAt);
  return [
    browser && os ? `Browser: ${browser} · Operating system: ${os}` : '',
    [
      signedIn ? `Signed in ${signedIn}` : '',
      session.isCurrent
        ? 'Current session'
        : lastActive
          ? `Last active ${lastActive}`
          : '',
      session.isCurrent && lastActive ? `Last active ${lastActive}` : '',
    ].filter(Boolean).join(' · '),
  ].filter(Boolean);
}

// Shared confirmation-dialog behaviour for the revoke and delete
// dialogs: initial focus, Tab trap (including the Turnstile
// iframe), Escape to close, and focus return to the trigger (or a
// fallback element when the trigger row no longer exists, for
// example after a successful revoke removes it).
interface SettingsDialogOptions {
  onClose: () => void;
  busy: boolean;
  trigger?: HTMLElement | null;
  fallbackRef?: RefObject<HTMLElement | null>;
}

function useSettingsDialog({ onClose, busy, trigger, fallbackRef }: SettingsDialogOptions) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const initialFocusRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    initialFocusRef.current?.focus();
  }, []);

  const close = useCallback(() => {
    if (busy) return;
    onClose();
    const target = trigger?.isConnected ? trigger : fallbackRef?.current;
    target?.focus?.();
  }, [busy, onClose, trigger, fallbackRef]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])'
    );
    if (!focusable?.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const onOverlayMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) close();
  };

  return { dialogRef, initialFocusRef, close, onKeyDown, onOverlayMouseDown };
}

// Password plus Turnstile confirmation shared by the revoke and
// delete dialogs. Tokens are single-use, so reset() remounts the
// widget for a fresh token after a failed attempt. When no site
// key is configured the widget renders nothing and the token
// stays empty, matching the auth pages.
function useCaptchaConfirmation(captchaSiteKey: string | undefined) {
  const siteKey = captchaSiteKey ?? TURNSTILE_SITE_KEY;
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaKey, setCaptchaKey] = useState(0);
  const resetCaptcha = useCallback(() => {
    setCaptchaToken('');
    setCaptchaKey((key) => key + 1);
  }, []);
  const captchaReady = !siteKey || Boolean(captchaToken);
  const captchaField = (
    <div className="settings-turnstile-slot">
      <Turnstile key={captchaKey} siteKey={siteKey} onToken={setCaptchaToken} />
    </div>
  );
  return { captchaToken, captchaReady, resetCaptcha, captchaField };
}

// Confirmation for signing out one other device, or every other
// device. Mounted fresh per open so password, error and captcha
// always start reset. The error renders directly below the
// password field.
interface RevokeSessionDialogProps {
  pending: PendingRevoke;
  onClose: () => void;
  onConfirm: (password: string, captchaToken: string) => Promise<void>;
  fallbackRef?: RefObject<HTMLElement | null>;
  captchaSiteKey?: string;
}

function RevokeSessionDialog({ pending, onClose, onConfirm, fallbackRef, captchaSiteKey }: RevokeSessionDialogProps) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { captchaToken, captchaReady, resetCaptcha, captchaField } =
    useCaptchaConfirmation(captchaSiteKey);
  const { dialogRef, initialFocusRef, close, onKeyDown, onOverlayMouseDown } =
    useSettingsDialog({ onClose, busy, trigger: pending.trigger, fallbackRef });

  const isAll = pending.type === 'all';
  const title = isAll ? 'Sign out all other devices?' : 'Sign out this device?';
  const canConfirm = password.length > 0 && captchaReady && !busy;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canConfirm) return;
    setBusy(true);
    setError('');
    try {
      await onConfirm(password, captchaToken);
      // Parent closes the dialog and refreshes the list.
    } catch (err) {
      setError(errorMessage(err, 'Could not sign out that device. Please try again.'));
      resetCaptcha();
      setBusy(false);
    }
  };

  return (
    <div className="settings-dialog-overlay" onMouseDown={onOverlayMouseDown}>
      <div
        ref={dialogRef}
        className="settings-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="settings-revoke-title"
        aria-describedby="settings-revoke-desc"
        onKeyDown={onKeyDown}
      >
        <div className="settings-dialog-header">
          <h2 id="settings-revoke-title">{title}</h2>
          <button
            type="button"
            className="settings-dialog-close"
            aria-label="Close dialog"
            disabled={busy}
            onClick={close}
          >
            <span className="settings-icon" aria-hidden="true">{ICONS.x}</span>
          </button>
        </div>
        <div id="settings-revoke-desc" className="settings-dialog-desc">
          {isAll ? (
            <p>
              This ends every other session ({pending.count}{' '}
              {pending.count === 1 ? 'device' : 'devices'}) and keeps this
              device signed in.
            </p>
          ) : (
            <>
              <p>
                This ends the session on {parseDeviceLabel(pending.session.deviceLabel).label}.
                That device will need to sign in again.
              </p>
              {sessionMeta(pending.session).map((line) => (
                <p key={line} className="settings-dialog-session-meta">{line}</p>
              ))}
            </>
          )}
        </div>
        <form onSubmit={submit}>
          <label className="settings-dialog-label" htmlFor="settings-revoke-password">
            Re-enter your password to confirm.
          </label>
          <input
            ref={initialFocusRef}
            id="settings-revoke-password"
            className="settings-input"
            type="password"
            placeholder="Password"
            autoComplete="current-password"
            value={password}
            disabled={busy}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'settings-revoke-error' : undefined}
            onChange={(e) => setPassword(e.target.value)}
          />
          {error && (
            <p id="settings-revoke-error" className="settings-error settings-dialog-error" role="alert">
              {error}
            </p>
          )}
          {captchaField}
          <div className="settings-dialog-footer">
            <button
              type="button"
              className="settings-btn settings-btn-outline"
              disabled={busy}
              onClick={close}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="settings-btn settings-btn-destructive-solid settings-btn-nowrap"
              disabled={!canConfirm}
              aria-busy={busy || undefined}
            >
              {busy && (
                <span className="settings-icon" aria-hidden="true">{ICONS.loader}</span>
              )}
              {busy ? 'Signing out' : isAll ? 'Sign out all other devices' : 'Sign out'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// Active sessions list for the session limit. There is no
// permanent password field: signing out another device (one or
// all) opens a confirmation dialog asking for the password and
// a Turnstile token. If this device is no longer active
// (revoked elsewhere), sign out locally instead of showing a list.
interface ActiveSessionsProps {
  sessionClient?: SessionLimitClient;
  onSignOut?: () => Promise<void> | void;
  captchaSiteKey?: string;
}

interface SessionsState {
  status: 'loading' | 'ready' | 'error';
  sessions: SessionListEntry[];
  maxSessions: number;
  message: string;
}

function ActiveSessions({ sessionClient = defaultSessionClient, onSignOut, captchaSiteKey }: ActiveSessionsProps) {
  const [state, setState] = useState<SessionsState>(() => {
    const cached = getCachedSessions();
    return cached
      ? { status: 'ready', sessions: cached.result.sessions, maxSessions: cached.result.maxSessions, message: '' }
      : { status: 'loading', sessions: [], maxSessions: 2, message: '' };
  });
  const [pending, setPending] = useState<PendingRevoke | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const applyResult = async (result: SessionResult): Promise<boolean> => {
    if (result.status !== 'active') {
      await onSignOut?.();
      return false;
    }
    setState({ status: 'ready', sessions: result.sessions, maxSessions: result.maxSessions, message: '' });
    return true;
  };

  const load = async (force = false): Promise<void> => {
    try {
      await applyResult(await prefetchSessions(sessionClient, { force }));
    } catch (err) {
      if (isSessionNotActive(err)) {
        await onSignOut?.();
        return;
      }
      setState((prev) => (prev.status === 'ready' ? prev
        : { status: 'error', sessions: [], maxSessions: 2, message: errorMessage(err, 'Could not load your active sessions.') }));
    }
  };

  useEffect(() => {
    // Loading the session registry, an external system.
    load();
    // Load once when the Account tab mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const confirmRevoke = async (password: string, captchaToken: string): Promise<void> => {
    if (!pending) return;
    try {
      const result = pending.type === 'all'
        ? await sessionClient.revokeOthers(password, captchaToken)
        : await sessionClient.revoke(pending.session.handle, password, captchaToken);
      setPending(null);
      invalidateSessionsCache();
      if (await applyResult(result)) {
        // Refresh so last-active times and labels are current.
        await load(true);
      }
      // The revoked row (and its button) is gone, so focus lands
      // on the section heading instead of being lost.
      if (!pending.trigger?.isConnected) headingRef.current?.focus();
      else pending.trigger.focus();
    } catch (err) {
      if (isSessionNotActive(err)) {
        setPending(null);
        await onSignOut?.();
        return;
      }
      // Rethrow so the dialog shows the error below the password
      // field and resets the single-use captcha token.
      throw err;
    }
  };

  const sessions = state.sessions.filter((session) => session.status === 'active');
  const others = sessions.filter((session) => !session.isCurrent);
  const openDialog = (
    next: { type: 'one'; session: SessionListEntry } | { type: 'all'; count: number }
  ) => (event: MouseEvent<HTMLButtonElement>) => {
    setPending({ ...next, trigger: event.currentTarget });
  };

  return (
    <>
      <h3 ref={headingRef} tabIndex={-1} className="settings-subsection-heading">Active sessions</h3>
      <p className="settings-section-desc">
        {state.status === 'ready' ? (
          <>You are signed in on <span className="settings-sessions-count">{sessions.length} of {state.maxSessions} devices</span>. Your account can be signed in on {state.maxSessions} devices at a time.</>
        ) : `Your account can be signed in on ${state.maxSessions} devices at a time.`}
      </p>
      {state.status === 'loading' && (
        <div className="settings-card settings-sessions-card" role="status" aria-label="Loading active sessions">
          <ul className="settings-sessions-list" aria-hidden="true">
            {[0, 1].map((row) => (
              <li key={row} className="settings-session-row settings-session-skeleton">
                <span className="settings-session-icon settings-skeleton-block" />
                <span className="settings-session-text">
                  <span className="settings-skeleton-line settings-skeleton-line-title" />
                  <span className="settings-skeleton-line" />
                  <span className="settings-skeleton-line settings-skeleton-line-short" />
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {state.status === 'error' && (
        <>
          <p className="settings-error" role="alert">{state.message}</p>
          <button type="button" className="settings-btn settings-btn-outline settings-sessions-retry" onClick={() => { setState({ status: 'loading', sessions: [], maxSessions: 2, message: '' }); load(true); }}>
            Retry
          </button>
        </>
      )}
      {state.status === 'ready' && (
        <>
          <div className="settings-card settings-sessions-card settings-sessions-reveal">
            <ul className="settings-sessions-list">
              {sessions.map((session) => (
                <li key={session.handle} className="settings-session-row">
                  <span className="settings-session-icon" aria-hidden="true">
                    {/iphone|android|ipad|mobile|phone/i.test(session.deviceLabel || '') ? ICONS.smartphone : ICONS.monitor}
                  </span>
                  <span className="settings-session-text">
                    <span className="settings-row-label">
                      {parseDeviceLabel(session.deviceLabel).label}
                      {session.isCurrent && <span className="settings-session-badge">This device</span>}
                    </span>
                    {sessionMeta(session).map((line) => (
                      <span key={line} className="settings-row-desc">{line}</span>
                    ))}
                  </span>
                  {!session.isCurrent && (
                    <button
                      type="button"
                      className="settings-btn settings-btn-outline settings-btn-nowrap"
                      onClick={openDialog({ type: 'one', session })}
                    >
                      Sign out
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
          {others.length > 0 && (
            <div className="settings-row settings-sessions-all">
              <div>
                <p className="settings-row-label">Sign out all other devices</p>
                <p className="settings-row-desc">Keep this device signed in and end every other session.</p>
              </div>
              <button
                type="button"
                className="settings-btn settings-btn-outline settings-btn-nowrap"
                onClick={openDialog({ type: 'all', count: others.length })}
              >
                Sign out all other devices
              </button>
            </div>
          )}
        </>
      )}
      {pending && (
        <RevokeSessionDialog
          pending={pending}
          onClose={() => setPending(null)}
          onConfirm={confirmRevoke}
          fallbackRef={headingRef}
          captchaSiteKey={captchaSiteKey}
        />
      )}
    </>
  );
}


interface AvatarPreviewDialogProps {
  previewUrl: string;
  busy: boolean;
  error: string;
  trigger: HTMLElement | null;
  onCancel: () => void;
  onSave: () => void;
}

// Preview before saving, matching the approved reference: 128px
// circular photo, Cancel / Save photo. Focus starts on Save, Tab
// stays inside, Escape cancels (unless saving), and closing returns
// focus to the control that opened the file picker.
function AvatarPreviewDialog({ previewUrl, busy, error, trigger, onCancel, onSave }: AvatarPreviewDialogProps) {
  const saveRef = useRef<HTMLButtonElement>(null);
  // The preview is always a canvas-encoded PNG data URL produced
  // locally from the decoded file; anything else is never rendered.
  const safePreviewUrl = previewUrl.startsWith('data:image/png;base64,')
    ? previewUrl
    : '';
  const { dialogRef, close, onKeyDown, onOverlayMouseDown } =
    useSettingsDialog({ onClose: onCancel, busy, trigger });
  useEffect(() => { saveRef.current?.focus(); }, []);
  return (
    <div className="settings-dialog-overlay" onMouseDown={onOverlayMouseDown}>
      <div
        ref={dialogRef}
        className="settings-dialog settings-avatar-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-avatar-title"
        aria-describedby="settings-avatar-desc"
        onKeyDown={onKeyDown}
      >
        <div className="settings-dialog-header">
          <h2 id="settings-avatar-title">Preview profile photo</h2>
          <button
            type="button"
            className="settings-dialog-close"
            aria-label="Close dialog"
            disabled={busy}
            onClick={close}
          >
            <span className="settings-icon" aria-hidden="true">{ICONS.x}</span>
          </button>
        </div>
        <p id="settings-avatar-desc" className="settings-dialog-desc">
          Your photo will appear in settings and the sidebar.
        </p>
        <img className="settings-avatar-preview" src={safePreviewUrl} alt="Profile photo preview" />
        {error && (
          <p className="settings-error settings-avatar-dialog-error" role="alert">{error}</p>
        )}
        <div className="settings-dialog-footer">
          <button
            type="button"
            className="settings-btn settings-btn-outline"
            disabled={busy}
            onClick={close}
          >
            Cancel
          </button>
          <button
            ref={saveRef}
            type="button"
            className="settings-btn settings-btn-primary"
            disabled={busy}
            aria-busy={busy || undefined}
            onClick={onSave}
          >
            {busy ? 'Saving' : 'Save photo'}
          </button>
        </div>
      </div>
    </div>
  );
}

interface ProfilePhotoProps {
  userDisplayName: string;
  initials: string;
  avatarUrl?: string | null;
  hasCustomAvatar?: boolean;
  onAvatarChange?: (change: AvatarChange) => void;
  uploadAvatar: (file: File) => Promise<AvatarChange>;
  removeAvatar: () => Promise<AvatarChange>;
}

// Identity row from the approved reference: 66px circular avatar
// with a blue camera button, Upload/Change photo and (only for a
// custom photo) red Remove actions on the right, format helper and
// a polite status live region underneath.
function ProfilePhoto({ userDisplayName, initials, avatarUrl, hasCustomAvatar, onAvatarChange, uploadAvatar, removeAvatar }: ProfilePhotoProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const uploadButtonRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const [pending, setPending] = useState<{ file: File; previewUrl: string; trigger: HTMLElement | null } | null>(null);
  const [busy, setBusy] = useState<'saving' | 'removing' | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [dialogError, setDialogError] = useState('');

  // The saved photo is served from storage; the local preview data
  // URL is dropped with the pending state on save, cancel or
  // unmount.

  const choose = (trigger: HTMLElement) => {
    if (busy) return;
    triggerRef.current = trigger;
    if (fileRef.current) {
      fileRef.current.value = '';
      fileRef.current.click();
    }
  };

  const onFile = (file: File | undefined) => {
    if (!file) return;
    setStatus('');
    setError('');
    setDialogError('');
    const validationError = validateAvatarFile(file);
    if (validationError) {
      setError(validationError);
      triggerRef.current?.focus();
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    // Decode before previewing so a corrupt or renamed file fails
    // here with a clear message; the server re-validates content.
    // The preview itself is re-encoded through a canvas (scaled to
    // at most 512px), so only locally produced PNG data is rendered.
    const probe = new Image();
    probe.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const scale = Math.min(
        1,
        512 / Math.max(probe.naturalWidth || 1, probe.naturalHeight || 1)
      );
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round((probe.naturalWidth || 1) * scale));
      canvas.height = Math.max(1, Math.round((probe.naturalHeight || 1) * scale));
      const context = canvas.getContext('2d');
      if (!context) {
        setError('This image could not be opened. Choose a JPEG, PNG or WebP image.');
        triggerRef.current?.focus();
        return;
      }
      context.drawImage(probe, 0, 0, canvas.width, canvas.height);
      setPending({
        file,
        previewUrl: canvas.toDataURL('image/png'),
        trigger: triggerRef.current,
      });
    };
    probe.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setError('This image could not be opened. Choose a JPEG, PNG or WebP image.');
      triggerRef.current?.focus();
    };
    probe.src = objectUrl;
  };

  const save = async () => {
    if (!pending || busy) return;
    setBusy('saving');
    setDialogError('');
    try {
      const change = await uploadAvatar(pending.file);
      onAvatarChange?.(change);
      setPending(null);
      setStatus('Profile photo updated.');
      // Controls are disabled while saving; return focus after the
      // busy state clears and they re-enable.
      const trigger = triggerRef.current || uploadButtonRef.current;
      window.setTimeout(() => trigger?.focus(), 0);
    } catch (err) {
      setDialogError(errorMessage(err, 'Profile photo could not be saved. Please try again.'));
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (busy) return;
    setBusy('removing');
    setStatus('');
    setError('');
    try {
      const change = await removeAvatar();
      onAvatarChange?.(change);
      setStatus('Profile photo removed.');
      // The Remove button unmounts with the custom photo; keep
      // keyboard focus on the remaining photo control once it
      // re-enables after the busy state clears.
      window.setTimeout(() => uploadButtonRef.current?.focus(), 0);
    } catch (err) {
      setError(errorMessage(err, 'Profile photo could not be removed. Please try again.'));
    } finally {
      setBusy(null);
    }
  };

  const photoLabel = avatarUrl ? 'Change photo' : 'Upload photo';
  return (
    <>
      <div className="settings-identity">
        <span className="settings-avatar-wrap">
          {avatarUrl ? (
            <img className="settings-avatar" src={avatarUrl} alt="" />
          ) : (
            <span className="settings-avatar" aria-hidden="true">{initials}</span>
          )}
          <button
            type="button"
            className="settings-avatar-camera"
            aria-label={avatarUrl ? 'Change profile photo' : 'Upload profile photo'}
            title={avatarUrl ? 'Change profile photo' : 'Upload profile photo'}
            disabled={Boolean(busy)}
            onClick={(event) => choose(event.currentTarget)}
          >
            <span className="settings-icon" aria-hidden="true">{ICONS.camera}</span>
          </button>
        </span>
        <span className="settings-identity-text">
          <span className="settings-identity-name">{userDisplayName}</span>
          <span className="settings-identity-sub">Personal account</span>
        </span>
        <span className="settings-avatar-actions">
          <button
            ref={uploadButtonRef}
            type="button"
            className="settings-btn settings-btn-outline settings-btn-nowrap"
            disabled={Boolean(busy)}
            aria-busy={busy === 'saving' || undefined}
            onClick={(event) => choose(event.currentTarget)}
          >
            {photoLabel}
          </button>
          {hasCustomAvatar && (
            <button
              type="button"
              className="settings-btn settings-btn-remove-photo settings-btn-nowrap"
              disabled={Boolean(busy)}
              aria-busy={busy === 'removing' || undefined}
              onClick={remove}
            >
              {busy === 'removing' ? 'Removing' : 'Remove'}
            </button>
          )}
        </span>
      </div>
      <p className="settings-avatar-helper">JPEG, PNG or WebP · Maximum 2 MB</p>
      <p
        className={`settings-avatar-status${error ? ' error' : ''}`}
        role={error ? 'alert' : 'status'}
        aria-live="polite"
      >
        {error || status}
      </p>
      <input
        ref={fileRef}
        type="file"
        accept={AVATAR_ACCEPT}
        aria-label="Choose profile photo"
        hidden
        onChange={(event) => onFile(event.target.files?.[0])}
      />
      {pending && (
        <AvatarPreviewDialog
          previewUrl={pending.previewUrl}
          busy={busy === 'saving'}
          error={dialogError}
          trigger={pending.trigger}
          onCancel={() => setPending(null)}
          onSave={save}
        />
      )}
    </>
  );
}

interface AccountSectionProps {
  userDisplayName: string;
  username?: string;
  userEmail?: string;
  avatarUrl?: string | null;
  hasCustomAvatar?: boolean;
  onAvatarChange?: (change: AvatarChange) => void;
  uploadAvatar: (file: File) => Promise<AvatarChange>;
  removeAvatar: () => Promise<AvatarChange>;
  onSignOut?: () => Promise<void> | void;
  onUsernameChange?: (username: string) => void;
  updateUsername: (value: string) => Promise<string>;
  sessionClient?: SessionLimitClient;
  captchaSiteKey?: string;
}

function AccountSection({ userDisplayName, username, userEmail, avatarUrl, hasCustomAvatar, onAvatarChange, uploadAvatar, removeAvatar, onSignOut, onUsernameChange, updateUsername, sessionClient, captchaSiteKey }: AccountSectionProps) {
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState('');
  const savedUsername = username || userDisplayName || '';
  const [usernameDraft, setUsernameDraft] = useState(savedUsername);
  const [usernameSaving, setUsernameSaving] = useState(false);
  const [usernameError, setUsernameError] = useState('');
  const [usernameStatus, setUsernameStatus] = useState('');
  const [previousSavedUsername, setPreviousSavedUsername] = useState(savedUsername);
  if (savedUsername !== previousSavedUsername) {
    setPreviousSavedUsername(savedUsername);
    setUsernameDraft(savedUsername);
  }
  const usernameChanged = normalizeUsername(usernameDraft) !== normalizeUsername(savedUsername);

  const saveUsername = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (usernameSaving || !usernameChanged) return;
    const { username: nextUsername, error: validationError } = validateUsername(usernameDraft);
    if (validationError) {
      setUsernameStatus('');
      setUsernameError(validationError);
      return;
    }
    setUsernameSaving(true);
    setUsernameError('');
    setUsernameStatus('');
    try {
      const saved = await updateUsername(nextUsername);
      setUsernameDraft(saved);
      onUsernameChange?.(saved);
      setUsernameStatus('Username updated.');
    } catch (err) {
      setUsernameError(errorMessage(err, 'Username could not be updated. Please try again.'));
    } finally {
      setUsernameSaving(false);
    }
  };
  const initials = (userDisplayName || 'DocChat')
    .split(/\s+/).filter(Boolean).slice(0, 2)
    .map((part) => part[0]).join('').toUpperCase();

  const signOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    setError('');
    try {
      await onSignOut?.();
    } catch (err) {
      setError(errorMessage(err, 'Sign out failed. Please try again.'));
      setSigningOut(false);
    }
  };

  return (
    <section aria-labelledby="settings-account-heading">
      <h2 id="settings-account-heading" className="settings-section-heading">Your account</h2>
      <p className="settings-section-desc">Manage your identity and active session.</p>
      <div className="settings-card">
        <ProfilePhoto
          userDisplayName={userDisplayName}
          initials={initials}
          avatarUrl={avatarUrl}
          hasCustomAvatar={hasCustomAvatar}
          onAvatarChange={onAvatarChange}
          uploadAvatar={uploadAvatar}
          removeAvatar={removeAvatar}
        />
        <div className="settings-separator" role="separator" />
        <form className="settings-username-form" onSubmit={saveUsername} noValidate>
          <div className="settings-field settings-username-field">
            <label htmlFor="settings-username">Username</label>
            <span className="settings-username-controls">
              <input
                id="settings-username"
                className="settings-input settings-username-input"
                type="text"
                value={usernameDraft}
                maxLength={USERNAME_MAX_LENGTH}
                autoComplete="username"
                aria-invalid={usernameError ? true : undefined}
                aria-describedby="settings-username-message"
                disabled={usernameSaving}
                onChange={(event) => {
                  setUsernameDraft(event.target.value);
                  setUsernameError('');
                  setUsernameStatus('');
                }}
              />
              <button
                type="submit"
                className="settings-btn settings-btn-outline settings-btn-nowrap"
                aria-label="Save username"
                disabled={usernameSaving || !usernameChanged}
                aria-busy={usernameSaving || undefined}
              >
                {usernameSaving ? 'Saving' : 'Save'}
              </button>
            </span>
          </div>
          <p
            id="settings-username-message"
            className={`settings-username-message${usernameError ? ' error' : ''}`}
            role={usernameError ? 'alert' : 'status'}
            aria-live="polite"
          >
            {usernameError || usernameStatus}
          </p>
        </form>
        {userEmail && (
          <dl className="settings-fields">
            <div className="settings-field">
              <dt>Email address</dt>
              <dd>{userEmail}</dd>
            </div>
          </dl>
        )}
      </div>

      <ActiveSessions sessionClient={sessionClient} onSignOut={onSignOut} captchaSiteKey={captchaSiteKey} />

      <h3 className="settings-subsection-heading">Session</h3>
      <div className="settings-row">
        <div>
          <p className="settings-row-label">Sign out</p>
          <p className="settings-row-desc">End your current DocChat session.</p>
        </div>
        <button
          type="button"
          className="settings-btn settings-btn-outline"
          disabled={signingOut}
          aria-busy={signingOut || undefined}
          onClick={signOut}
        >
          <span className="settings-icon" aria-hidden="true">
            {signingOut ? ICONS.loader : ICONS.logOut}
          </span>
          {signingOut ? 'Signing out' : 'Sign out'}
        </button>
      </div>
      {error && <p className="settings-error" role="alert">{error}</p>}
    </section>
  );
}

interface DeleteAccountDialogProps {
  open: boolean;
  onClose: () => void;
  onDeleted?: () => void;
  deleteAccount: (password: string, captchaToken: string) => Promise<unknown>;
  trigger?: HTMLElement | null;
  captchaSiteKey?: string;
}

function DeleteAccountDialog({ open, onClose, onDeleted, deleteAccount, trigger, captchaSiteKey }: DeleteAccountDialogProps) {
  const [confirmText, setConfirmText] = useState('');
  const [password, setPassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const { captchaToken, captchaReady, resetCaptcha, captchaField } =
    useCaptchaConfirmation(captchaSiteKey);
  // Parent mounts a fresh dialog per open, so confirmation input,
  // error and captcha always start reset.
  const { dialogRef, initialFocusRef, close, onKeyDown, onOverlayMouseDown } =
    useSettingsDialog({ onClose, busy: deleting, trigger });

  if (!open) return null;

  const canDelete =
    confirmText === 'DELETE' && password.length > 0 && captchaReady && !deleting;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canDelete) return;
    setDeleting(true);
    setError('');
    try {
      await deleteAccount(password, captchaToken);
      onDeleted?.();
    } catch (err) {
      setError(errorMessage(err, 'Account deletion failed. Please try again.'));
      resetCaptcha();
      setDeleting(false);
    }
  };

  return (
    <div className="settings-dialog-overlay" onMouseDown={onOverlayMouseDown}>
      <div
        ref={dialogRef}
        className="settings-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="settings-delete-title"
        aria-describedby="settings-delete-desc"
        onKeyDown={onKeyDown}
      >
        <div className="settings-dialog-header">
          <h2 id="settings-delete-title">Delete your account?</h2>
          <button
            type="button"
            className="settings-dialog-close"
            aria-label="Close dialog"
            disabled={deleting}
            onClick={close}
          >
            <span className="settings-icon" aria-hidden="true">{ICONS.x}</span>
          </button>
        </div>
        <p id="settings-delete-desc" className="settings-dialog-desc">
          This permanently deletes your account, your uploaded documents and
          their stored originals, indexed document content, conversations and
          usage records. This action cannot be undone.
        </p>
        <form onSubmit={submit}>
          <label className="settings-dialog-label" htmlFor="settings-delete-confirm">
            Type DELETE to confirm.
          </label>
          <input
            ref={initialFocusRef}
            id="settings-delete-confirm"
            className="settings-input"
            type="text"
            placeholder="DELETE"
            autoComplete="off"
            value={confirmText}
            disabled={deleting}
            onChange={(e) => setConfirmText(e.target.value)}
          />
          <label className="settings-dialog-label" htmlFor="settings-delete-password">
            Re-enter your password.
          </label>
          <input
            id="settings-delete-password"
            className="settings-input"
            type="password"
            placeholder="Password"
            autoComplete="current-password"
            value={password}
            disabled={deleting}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'settings-delete-error' : undefined}
            onChange={(e) => setPassword(e.target.value)}
          />
          {error && (
            <p id="settings-delete-error" className="settings-error settings-dialog-error" role="alert">
              {error}
            </p>
          )}
          {captchaField}
          <div className="settings-dialog-footer">
            <button
              type="button"
              className="settings-btn settings-btn-outline"
              disabled={deleting}
              onClick={close}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="settings-btn settings-btn-destructive-solid settings-btn-nowrap"
              disabled={!canDelete}
              aria-busy={deleting || undefined}
            >
              {deleting && (
                <span className="settings-icon" aria-hidden="true">{ICONS.loader}</span>
              )}
              {deleting ? 'Deleting account' : 'Delete account'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface DataPrivacySectionProps {
  onAccountDeleted?: () => void;
  deleteAccount: (password: string, captchaToken: string) => Promise<unknown>;
  captchaSiteKey?: string;
}

function DataPrivacySection({ onAccountDeleted, deleteAccount, captchaSiteKey }: DataPrivacySectionProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteTrigger, setDeleteTrigger] = useState<HTMLElement | null>(null);

  // Focus return is handled by the dialog itself.
  const closeDialog = () => setDialogOpen(false);

  return (
    <section aria-labelledby="settings-data-heading">
      <h2 id="settings-data-heading" className="settings-section-heading">Data &amp; privacy</h2>
      <p className="settings-section-desc">Manage your personal data and account.</p>
      <div className="settings-card">
        <div className="settings-row">
          <div>
            <p className="settings-row-label">Export your data</p>
            <p className="settings-row-desc">
              Download your documents text, chats and messages as JSON.
              Documents and chats are kept until you delete them; AI usage
              records are purged after 90 days.
            </p>
          </div>
          <button type="button" className="settings-btn settings-btn-outline settings-btn-nowrap" onClick={async () => {
            const data = await docChatRepository.exportUserData();
            const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
            const link = document.createElement('a');
            link.href = url; link.download = 'docchat-export.json'; link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          }}>Export data</button>
        </div>
      </div>
      <div className="settings-card settings-danger-zone">
        <h3 className="settings-danger-heading">
          <span className="settings-icon" aria-hidden="true">{ICONS.triangleAlert}</span>
          Danger zone
        </h3>
        <div className="settings-separator" role="separator" />
        <div className="settings-row">
          <div>
            <p className="settings-row-label">Delete account</p>
            <p className="settings-row-desc">
              Permanently delete your account, documents and conversations.
              This action cannot be undone.
            </p>
          </div>
          <button
            type="button"
            className="settings-btn settings-btn-destructive-outline settings-btn-nowrap"
            onClick={(event) => { setDeleteTrigger(event.currentTarget); setDialogOpen(true); }}
          >
            <span className="settings-icon" aria-hidden="true">{ICONS.trash}</span>
            Delete account
          </button>
        </div>
      </div>
      {dialogOpen && (
        <DeleteAccountDialog
          open={dialogOpen}
          onClose={closeDialog}
          onDeleted={onAccountDeleted}
          deleteAccount={deleteAccount}
          trigger={deleteTrigger}
          captchaSiteKey={captchaSiteKey}
        />
      )}
    </section>
  );
}

export interface SettingsPageProps {
  userDisplayName: string;
  username?: string;
  userEmail?: string;
  avatarUrl?: string | null;
  hasCustomAvatar?: boolean;
  onAvatarChange?: (change: AvatarChange) => void;
  uploadAvatar?: (file: File) => Promise<AvatarChange>;
  removeAvatar?: () => Promise<AvatarChange>;
  onSignOut?: () => Promise<void> | void;
  onAccountDeleted?: () => void;
  deleteAccount?: (password: string, captchaToken: string) => Promise<unknown>;
  updateUsername?: (value: string) => Promise<string>;
  onUsernameChange?: (username: string) => void;
  sessionClient?: SessionLimitClient;
  captchaSiteKey?: string;
  settingsTab?: string;
  onTabChange?: (tab: string) => void;
}

export default function SettingsPage({
  userDisplayName,
  username,
  userEmail,
  avatarUrl,
  hasCustomAvatar,
  onAvatarChange,
  uploadAvatar = (file) => authRepository.uploadAvatar(file),
  removeAvatar = () => authRepository.removeAvatar(),
  onSignOut,
  onAccountDeleted,
  deleteAccount = (password, captchaToken) => authRepository.deleteAccount(password, captchaToken),
  updateUsername = (value) => authRepository.updateUsername(value),
  onUsernameChange,
  sessionClient,
  captchaSiteKey,
  settingsTab = 'general',
  onTabChange,
}: SettingsPageProps) {
  const tabFromRoute = settingsTab === 'privacy' ? 'data' : settingsTab;
  const [activeTab, setActiveTab] = useState<SettingsTabId>(
    isSettingsTabId(tabFromRoute) ? tabFromRoute : 'general'
  );
  const [previousRouteTab, setPreviousRouteTab] = useState(tabFromRoute);
  if (tabFromRoute !== previousRouteTab) {
    setPreviousRouteTab(tabFromRoute);
    setActiveTab(isSettingsTabId(tabFromRoute) ? tabFromRoute : 'general');
  }
  const selectTab = (id: SettingsTabId) => {
    setActiveTab(id);
    onTabChange?.(id === 'data' ? 'privacy' : id);
  };
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  useEffect(() => {
    // Prefetch active sessions on entering Settings so the Account
    // tab renders from cache; failures surface there, not here.
    prefetchSessions(sessionClient || defaultSessionClient).catch(() => {});
  }, [sessionClient]);

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next: number | null = null;
    if (event.key === 'ArrowRight') next = (index + 1) % TABS.length;
    else if (event.key === 'ArrowLeft') next = (index + TABS.length - 1) % TABS.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = TABS.length - 1;
    if (next === null) return;
    event.preventDefault();
    selectTab(TABS[next]?.id ?? 'general');
    tabRefs.current[next]?.focus();
  };

  return (
    <section className="settings-page" aria-labelledby="settings-heading">
      <h1 id="settings-heading" className="settings-title">Settings</h1>
      <p className="settings-subtitle">Manage your preferences and account settings.</p>

      <div className="settings-tabs" role="tablist" aria-label="Settings">
        {TABS.map((tab, index) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => { tabRefs.current[index] = el; }}
              type="button"
              role="tab"
              id={`settings-tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={`settings-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              className={`settings-tab${selected ? ' active' : ''}`}
              onClick={() => selectTab(tab.id)}
              onKeyDown={(event) => onTabKeyDown(event, index)}
            >
              <span className="settings-icon" aria-hidden="true">{tab.icon}</span>
              {tab.label}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={`settings-panel-${activeTab}`}
        aria-labelledby={`settings-tab-${activeTab}`}
        className="settings-tabpanel"
      >
        <div key={activeTab} className="settings-panel-enter">
        {activeTab === 'general' && <AppearanceSection />}
        {activeTab === 'account' && (
          <AccountSection
            userDisplayName={userDisplayName}
            username={username}
            userEmail={userEmail}
            avatarUrl={avatarUrl}
            hasCustomAvatar={hasCustomAvatar}
            onAvatarChange={onAvatarChange}
            uploadAvatar={uploadAvatar}
            removeAvatar={removeAvatar}
            onSignOut={onSignOut}
            onUsernameChange={onUsernameChange}
            updateUsername={updateUsername}
            sessionClient={sessionClient}
            captchaSiteKey={captchaSiteKey}
          />
        )}
        {activeTab === 'data' && (
          <DataPrivacySection
            onAccountDeleted={onAccountDeleted}
            deleteAccount={deleteAccount}
            captchaSiteKey={captchaSiteKey}
          />
        )}
        </div>
      </div>
    </section>
  );
}
