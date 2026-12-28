import { useEffect, useRef, useState, type ReactElement, type SVGProps } from 'react';
import type { SessionListEntry } from '../types/session';
import { errorMessage } from '../utils/errorMessage';
import { useCursorRipple } from '../hooks/useCursorRipple';
import { THEME_CHANGE_EVENT, resolvedTheme, setThemePreference } from '../utils/theme';
import Turnstile, { TURNSTILE_SITE_KEY } from './Turnstile';
import AnimatedLogo from './AnimatedLogo';
import '../styles/signin.css';

// Device-limit screen, styled to the approved split-screen auth
// design: same header, left product panel, signature cursor and
// fluid canvas (in the App public shell) as sign-in, so a blocked
// third device lands on a familiar page in either theme. Session
// data comes from the session function: each entry is { handle,
// deviceLabel, status, isCurrent, createdAt, lastSeenAt,
// expiresAt }. Handles are opaque; no session id or token is ever
// shown. Copy avoids em dashes per house style.

const ip: SVGProps<SVGSVGElement> = {
  viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.75,
  strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
};
const I = {
  sun: (<svg {...ip}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>),
  moon: (<svg {...ip}><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /></svg>),
  monitor: (<svg {...ip}><rect width="20" height="14" x="2" y="3" rx="2" /><path d="M8 21h8" /><path d="M12 17v4" /></svg>),
  smartphone: (<svg {...ip}><rect width="14" height="20" x="5" y="2" rx="2" ry="2" /><path d="M12 18h.01" /></svg>),
  shield: (<svg {...ip}><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /></svg>),
};

export function formatSessionWhen(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function sessionDeviceIcon(deviceLabel = ''): ReactElement {
  return /iphone|android|ipad|mobile|phone/i.test(deviceLabel)
    ? I.smartphone
    : I.monitor;
}

interface DeviceLimitProps {
  sessions?: SessionListEntry[];
  maxSessions?: number;
  onRevoke?: (handle: string, password: string, captchaToken: string) => Promise<unknown> | unknown;
  onRevokeOthers?: (password: string, captchaToken: string) => Promise<unknown> | unknown;
  onRetry?: () => Promise<unknown> | unknown;
  onSignOut?: () => void;
}

export default function DeviceLimit({
  sessions = [],
  maxSessions = 2,
  onRevoke,
  onRevokeOthers,
  onRetry,
  onSignOut,
}: DeviceLimitProps) {
  const [password, setPassword] = useState('');
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaKey, setCaptchaKey] = useState(0);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [theme, setTheme] = useState(() => resolvedTheme());
  const rootRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useCursorRipple(rootRef, 'lp-ripple si-ripple');

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const onThemeChange = () => setTheme(resolvedTheme());
    window.addEventListener(THEME_CHANGE_EVENT, onThemeChange);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, onThemeChange);
  }, []);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setThemePreference(next);
    setTheme(next);
  };

  const others = sessions.filter((s) => !s.isCurrent && s.status === 'active');

  const run = async (key: string, fn: (password: string, captchaToken: string) => Promise<unknown> | unknown) => {
    if (busy) return;
    if (!password) {
      setError('Re-enter your password to sign out another device.');
      return;
    }
    // Turnstile tokens are single-use and expire after about five
    // minutes. Never submit without a live token: the server would
    // reject it as a failed verification and count a password
    // attempt, even though the widget may have shown success for a
    // token that has since expired or been consumed.
    if (TURNSTILE_SITE_KEY && !captchaToken) {
      setError('Complete the verification below and try again.');
      return;
    }
    setBusy(key);
    setError('');
    try {
      const result = await fn(password, captchaToken);
      // A blocked result carrying an error (for example the target
      // device already signed out) is a failure the user must see,
      // not a silent stay on this screen.
      if (result && typeof result === 'object') {
        const r = result as { status?: string; code?: string; error?: string };
        if (r.error && (r.status === 'blocked' || r.code === 'target_not_found')) {
          throw new Error(r.error);
        }
      }
      setPassword('');
    } catch (err) {
      setError(errorMessage(err, 'Could not sign out that device. Please try again.'));
    } finally {
      // The token was consumed by this attempt whether it succeeded,
      // failed, or left this device still blocked. Always remount
      // the widget so a retry gets a fresh token instead of
      // resubmitting a spent one.
      setCaptchaToken(''); setCaptchaKey((k) => k + 1);
      setBusy('');
    }
  };

  const retry = async () => {
    if (busy) return;
    setBusy('retry');
    setError('');
    try {
      await onRetry?.();
    } catch (err) {
      setError(errorMessage(err, 'Could not check your devices. Please try again.'));
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="si-page si-page-device" ref={rootRef}>
      <header className="si-header">
        <div className="si-header-inner">
          <span className="si-brand">
            <AnimatedLogo className="si-logo" />
            <span>DocChat</span>
          </span>
          <div className="si-header-actions">
            <button
              type="button"
              className="si-theme-toggle"
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-pressed={theme === 'dark'}
              onClick={toggleTheme}
            >
              {theme === 'dark' ? I.sun : I.moon}
            </button>
          </div>
        </div>
      </header>
      <main className="si-main">
        <section className="si-intro" aria-label="About DocChat">
          <div className="si-intro-inner">
            <h1 className="si-hero">
              <span>Your documents.</span>
              <span>Your answers.</span>
              <span className="si-hero-accent">Backed by sources.</span>
            </h1>
            <p className="si-desc">
              Ask your documents questions and check every answer against
              its source.
            </p>
          </div>
        </section>
        <section className="si-form-area" aria-label="Device limit">
          <div className="si-form-wrap">
            <div className="auth-card" role="alert">
              <div className="auth-state-icon" aria-hidden="true">{I.shield}</div>
              <div className="auth-header">
                <h1 className="auth-title" ref={headingRef} tabIndex={-1}>
                  Signed in on {maxSessions} devices
                </h1>
                <p className="auth-subtitle">
                  Your account can be signed in on {maxSessions} devices at a
                  time. Sign out one of these devices to continue here.
                </p>
              </div>

              <ul className="device-limit-list">
                {others.map((session) => (
                  <li key={session.handle} className="device-limit-row">
                    <span className="device-limit-icon" aria-hidden="true">
                      {sessionDeviceIcon(session.deviceLabel)}
                    </span>
                    <span className="device-limit-text">
                      <strong>{session.deviceLabel}</strong>
                      <small>Last active {formatSessionWhen(session.lastSeenAt)}</small>
                    </span>
                    <button
                      type="button"
                      className="device-limit-signout"
                      disabled={Boolean(busy)}
                      aria-busy={busy === session.handle || undefined}
                      onClick={() =>
                        run(session.handle, (pw: string, tok: string) => onRevoke?.(session.handle, pw, tok))
                      }
                    >
                      {busy === session.handle ? 'Signing out' : 'Sign out'}
                    </button>
                  </li>
                ))}
              </ul>

              <div className="form-group device-limit-password">
                <label className="form-label" htmlFor="device-limit-password">
                  Enter your current password
                </label>
                <input
                  id="device-limit-password"
                  className="auth-input"
                  type="password"
                  autoComplete="current-password"
                  placeholder="Current password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
                {error && <p className="auth-message error" role="alert">{error}</p>}
                <Turnstile key={captchaKey} onToken={setCaptchaToken} />
                <p className="form-hint">
                  Your password confirms it is you before another device is
                  signed out.
                </p>
              </div>

              <button
                type="button"
                className="auth-button device-limit-all"
                disabled={Boolean(busy)}
                aria-busy={busy === 'all' || undefined}
                onClick={() => run('all', (pw: string, tok: string) => onRevokeOthers?.(pw, tok))}
              >
                {busy === 'all' ? 'Signing out' : 'Sign out all other devices'}
              </button>
              <p className="auth-account-row device-limit-links">
                <button
                  type="button"
                  className="auth-toggle-button"
                  disabled={Boolean(busy)}
                  aria-busy={busy === 'retry' || undefined}
                  onClick={retry}
                >
                  {busy === 'retry' ? 'Checking' : 'I signed out elsewhere, check again'}
                </button>
              </p>
              <p className="auth-account-row device-limit-links">
                <button type="button" className="auth-toggle-button" onClick={onSignOut}>
                  Sign out on this device instead
                </button>
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
