import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode, type SVGProps } from 'react';
import { errorMessage } from '../utils/errorMessage';
import { Button } from './ui';
import { authRepository } from '../data/authRepository';
import { EYE_ICON, EYE_OFF_ICON } from './Auth';

const ip: SVGProps<SVGSVGElement> = {
  viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.75,
  strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
};
const LOCK_ICON = (
  <svg {...ip}><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
);
const CHECK_CIRCLE_ICON = (
  <svg {...ip}><circle cx="12" cy="12" r="10" /><path d="m9 12 2 2 4-4" /></svg>
);
const ALERT_ICON = (
  <svg {...ip}><circle cx="12" cy="12" r="10" /><path d="M12 8v4M12 16h.01" /></svg>
);
const HINT_ICONS = {
  neutral: (<svg {...ip}><circle cx="12" cy="12" r="9" /></svg>),
  good: (<svg {...ip}><path d="M20 6 9 17l-5-5" /></svg>),
  bad: (<svg {...ip}><path d="M18 6 6 18M6 6l12 12" /></svg>),
};

// Recovery links arrive with type=recovery plus session tokens in the
// hash (implicit flow) or a code in the search params. Expired or
// already-used links arrive with error params instead and no session.
export interface RecoveryLinkState {
  hasToken: boolean;
  linkError: string;
}

export function recoveryLinkState(
  location: Pick<Location, 'hash' | 'search'> = window.location
): RecoveryLinkState {
  const hash = new URLSearchParams((location.hash || '').replace(/^#/, ''));
  const search = new URLSearchParams(location.search || '');
  const get = (key: string) => hash.get(key) || search.get(key);
  const errorCode = get('error_code') || get('error');
  return {
    hasToken: get('type') === 'recovery' || Boolean(get('access_token') || get('code')),
    linkError: errorCode
      ? (errorCode === 'otp_expired'
        ? 'This reset link has expired or has already been used.'
        : 'This reset link is invalid or has already been used.')
      : '',
  };
}

type HintKind = keyof typeof HINT_ICONS;

function Hint({ id, kind, children }: { id: string; kind: HintKind; children: ReactNode }) {
  return (
    <p className={`reset-hint ${kind}`} id={id} aria-live="polite">
      {HINT_ICONS[kind]}
      <span>{children}</span>
    </p>
  );
}

interface ResetFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  show: boolean;
  onToggleShow: () => void;
  placeholder?: string;
  invalid?: boolean;
  describedBy?: string;
}

function ResetField({ id, label, value, onChange, show, onToggleShow, placeholder, invalid, describedBy }: ResetFieldProps) {
  return (
    <div className="form-group">
      <label htmlFor={id} className="form-label">{label}</label>
      <div className="password-field">
        <input
          id={id}
          className={`auth-input${invalid ? ' auth-input-error' : ''}`}
          type={show ? 'text' : 'password'}
          placeholder={placeholder}
          value={value}
          onChange={onChange}
          autoComplete="new-password"
          aria-invalid={invalid ? 'true' : undefined}
          aria-describedby={describedBy}
        />
        <button
          type="button"
          className="password-toggle"
          onClick={onToggleShow}
          aria-label={show ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={show}
        >
          {show ? EYE_OFF_ICON : EYE_ICON}
        </button>
      </div>
    </div>
  );
}

// Shown after a password-reset email link lands back on the app
// (Supabase PASSWORD_RECOVERY event / type=recovery in the URL),
// inside the shared split-screen authentication layout. The recovery
// session, token handling and update call are unchanged.
interface PasswordRecoveryProps {
  onDone?: () => void;
  onSignIn?: () => void;
  onRequestNewLink?: () => void;
  hasSession?: boolean;
}

function PasswordRecovery({ onDone, onSignIn, onRequestNewLink, hasSession = true }: PasswordRecoveryProps) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [authError, setAuthError] = useState('');
  const [succeeded, setSucceeded] = useState(false);
  const [link] = useState(() => recoveryLinkState());
  const [tokenTimedOut, setTokenTimedOut] = useState(false);
  const doneRef = useRef(false);

  // A token in the URL with no session yet means Supabase is still
  // establishing the recovery session. Only call it invalid if no
  // session appears, so a slow link is never rejected early.
  const checking = !hasSession && link.hasToken && !link.linkError && !tokenTimedOut;
  useEffect(() => {
    if (!checking) return undefined;
    const timer = window.setTimeout(() => setTokenTimedOut(true), 5000);
    return () => window.clearTimeout(timer);
  }, [checking]);

  // Success is shown only after the update confirms, then the
  // existing automatic redirect to the workspace runs on the next
  // frame so the success state paints during the transition. No
  // artificial delay and no extra interaction.
  useEffect(() => {
    if (!succeeded || doneRef.current) return undefined;
    const frame = requestAnimationFrame(() => {
      if (!doneRef.current) {
        doneRef.current = true;
        onDone?.();
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [succeeded, onDone]);

  const lengthValid = password.length >= 8;
  const lengthError = submitted && !lengthValid;
  const matchValid = confirmPassword !== '' && password === confirmPassword;
  const matchError = !matchValid && (submitted || confirmPassword.length > 0);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (loading || succeeded) return;
    setSubmitted(true);
    if (!lengthValid || !matchValid) return;
    setLoading(true);
    setAuthError('');
    try {
      const { error } = await authRepository.updatePassword(password);
      if (error) throw error;
      setSucceeded(true);
    } catch (error) {
      setAuthError(errorMessage(error, 'Could not update your password. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  if (succeeded) {
    return (
      <div className="auth-card">
        <div className="auth-header auth-state-enter" role="status">
          <span className="auth-state-icon reset-success-icon" aria-hidden="true">{CHECK_CIRCLE_ICON}</span>
          <h1 className="auth-title">Password updated</h1>
          <p className="auth-subtitle">Your password has been successfully changed. Taking you to your workspace.</p>
        </div>
      </div>
    );
  }

  if (link.linkError || (!hasSession && !checking)) {
    return (
      <div className="auth-card">
        <div className="auth-header auth-state-enter" role="alert">
          <span className="auth-state-icon reset-error-icon" aria-hidden="true">{ALERT_ICON}</span>
          <h1 className="auth-title">Reset link not valid</h1>
          <p className="auth-subtitle">
            {link.linkError || 'This page needs a password reset link from your email. Request a new link and try again.'}
          </p>
        </div>
        <div className="auth-confirmation auth-state-enter">
          <Button className="auth-button" type="button" onClick={onRequestNewLink}>
            Request a new link
          </Button>
          <p className="auth-account-row">
            Remember your password?{' '}
            <button type="button" className="auth-toggle-button" onClick={onSignIn}>
              Sign in
            </button>
          </p>
        </div>
      </div>
    );
  }

  if (checking) {
    return (
      <div className="auth-card">
        <div className="auth-header auth-state-enter" role="status">
          <span className="auth-state-icon" aria-hidden="true">{LOCK_ICON}</span>
          <h1 className="auth-title">Choose a new password</h1>
          <p className="auth-subtitle">Verifying your reset link.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-card">
      <div className="auth-header">
        <span className="auth-state-icon" aria-hidden="true">{LOCK_ICON}</span>
        <h1 className="auth-title">Choose a new password</h1>
        <p className="auth-subtitle">Create a new password to securely access your DocChat account.</p>
      </div>
      <form className="auth-form auth-state-enter" onSubmit={handleSubmit} noValidate>
        <div>
          <ResetField
            id="new-password"
            label="New password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            show={showPassword}
            onToggleShow={() => setShowPassword((prev) => !prev)}
            placeholder="Create a new password"
            invalid={lengthError}
            describedBy="new-password-hint"
          />
          <Hint id="new-password-hint" kind={lengthValid ? 'good' : lengthError ? 'bad' : 'neutral'}>
            {lengthError
              ? (password ? 'Password must be at least 8 characters.' : 'Password is required.')
              : 'At least 8 characters'}
          </Hint>
        </div>
        <div>
          <ResetField
            id="confirm-new-password"
            label="Confirm new password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            show={showConfirmPassword}
            onToggleShow={() => setShowConfirmPassword((prev) => !prev)}
            placeholder="Re-enter your new password"
            invalid={matchError}
            describedBy="confirm-new-password-hint"
          />
          <Hint id="confirm-new-password-hint" kind={matchValid ? 'good' : matchError ? 'bad' : 'neutral'}>
            {matchValid
              ? 'Passwords match'
              : matchError
                ? (confirmPassword ? 'Passwords do not match.' : 'Please confirm your password.')
                : 'Passwords must match'}
          </Hint>
        </div>
        <div className="reset-message-slot" role="alert" aria-live="polite">
          {authError}
        </div>
        <Button className="auth-button" type="submit" disabled={loading}>
          {loading ? (
            <>
              <span className="spinner"></span>
              Updating password...
            </>
          ) : 'Update password'}
        </Button>
      </form>
      <div className="auth-footer">
        <p className="auth-account-row">
          Remember your password?{' '}
          <button type="button" className="auth-toggle-button" onClick={onSignIn}>
            Sign in
          </button>
        </p>
      </div>
    </div>
  );
}

export default PasswordRecovery;
