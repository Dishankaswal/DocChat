import { useState } from 'react';
import { Button } from './ui';
import { authRepository } from '../data/authRepository';
import PrivacyNotice from './PrivacyNotice';
import Turnstile, { TURNSTILE_SITE_KEY } from './Turnstile';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateAuthForm({ isLogin, mode, firstName, lastName, email, password, confirmPassword }) {
  const errors = {};
  if (mode === 'forgot') {
    if (!email.trim()) errors.email = 'Email address is required.';
    else if (!EMAIL_PATTERN.test(email.trim())) errors.email = 'Enter a valid email address.';
    return errors;
  }
  if (!isLogin) {
    if (!firstName.trim()) errors.firstName = 'First name is required.';
    if (!lastName.trim()) errors.lastName = 'Last name is required.';
  }
  if (!email.trim()) {
    errors.email = 'Email address is required.';
  } else if (!EMAIL_PATTERN.test(email.trim())) {
    errors.email = 'Enter a valid email address.';
  }
  if (!password) {
    errors.password = 'Password is required.';
  } else if (!isLogin && password.length < 8) {
    errors.password = 'Password must be at least 8 characters.';
  }
  if (!isLogin) {
    if (!confirmPassword) {
      errors.confirmPassword = 'Please confirm your password.';
    } else if (confirmPassword !== password) {
      errors.confirmPassword = 'Passwords do not match.';
    }
  }
  return errors;
}

function FieldError({ id, error }) {
  if (!error) return null;
  return (
    <p className="form-error" id={id} role="alert">
      {error}
    </p>
  );
}

const EYE_ICON = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);
const EYE_OFF_ICON = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9.9 5.2A9.8 9.8 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-2.9 3.7M6.6 6.6A16.5 16.5 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6" />
    <path d="m2 2 20 20" />
    <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
  </svg>
);

function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  error,
  hint,
  show,
  onToggleShow,
  placeholder = '••••••••',
  labelAction,
  iconToggle = false,
}) {
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className="form-group">
      {labelAction ? (
        <div className="form-label-row">
          <label htmlFor={id} className="form-label">{label}</label>
          {labelAction}
        </div>
      ) : (
        <label htmlFor={id} className="form-label">{label}</label>
      )}
      <div className="password-field">
        <input
          id={id}
          className={`auth-input${error ? ' auth-input-error' : ''}`}
          type={show ? 'text' : 'password'}
          placeholder={placeholder}
          value={value}
          onChange={onChange}
          autoComplete={autoComplete}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={describedBy}
        />
        <button
          type="button"
          className="password-toggle"
          onClick={onToggleShow}
          aria-label={show ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={show}
        >
          {iconToggle ? (show ? EYE_OFF_ICON : EYE_ICON) : (show ? 'Hide' : 'Show')}
        </button>
      </div>
      {hint && !error && <p className="form-hint" id={hintId}>{hint}</p>}
      <FieldError id={errorId} error={error} />
    </div>
  );
}

function Auth({ initialMode = 'login', onModeChange, variant, onDemo, demoIcon }) {
  // 'signin' and 'signup' render inside the shared split-screen
  // authentication page; no variant keeps the legacy ocean card
  // used by password recovery.
  const isPageVariant = variant === 'signin' || variant === 'signup';
  const isSignInVariant = variant === 'signin';
  const [mode, setMode] = useState(
    initialMode === 'signup' || initialMode === 'forgot' ? initialMode : 'login'
  ); // login | signup | forgot
  const isLogin = mode !== 'signup';
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState({ text: '', type: '' });
  const [resendCooldown, setResendCooldown] = useState(0);
  const [captchaToken, setCaptchaToken] = useState('');

  const clearError = (field) => {
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const switchMode = (next) => {
    const nextMode = next ?? (mode === 'login' ? 'signup' : 'login');
    setMode(nextMode);
    // Each form has its own path; switching pushes a history entry.
    onModeChange?.(nextMode);
    setMessage({ text: '', type: '' });
    setErrors({});
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
  };

  const handleAuth = async (e) => {
    e.preventDefault();
    const formErrors = validateAuthForm({
      isLogin,
      mode,
      firstName,
      lastName,
      email,
      password,
      confirmPassword,
    });
    setErrors(formErrors);
    if (Object.keys(formErrors).length > 0) {
      setMessage({ text: '', type: '' });
      return;
    }

    if (TURNSTILE_SITE_KEY && !captchaToken) {
      setMessage({ text: 'Please complete the CAPTCHA verification.', type: 'error' });
      return;
    }
    setLoading(true);
    setMessage({ text: '', type: '' });

    try {
      if (mode === 'forgot') {
        const { error } = await authRepository.requestPasswordReset(email.trim(), captchaToken);
        if (error) throw error;
        setMessage({
          text: 'If an account exists for that email, a password reset link is on its way.',
          type: 'success',
        });
      } else if (mode === 'login') {
        const { error } = await authRepository.signIn({
          email: email.trim(),
          password,
          captchaToken,
        });
        if (error) throw error;
        setMessage({ text: 'Login successful!', type: 'success' });
      } else {
        const { error } = await authRepository.signUp({
          email: email.trim(),
          password,
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          captchaToken,
        });
        if (error) throw error;
        setMessage({
          text: 'Sign up successful! Check your email for confirmation.',
          type: 'success',
        });
      }
    } catch (error) {
      setMessage({ text: error.message, type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (resendCooldown > 0) return;
    if (!EMAIL_PATTERN.test(email.trim())) {
      setErrors({ email: 'Enter your email address first.' });
      return;
    }
    setLoading(true);
    try {
      const { error } = await authRepository.resendVerification(email.trim(), captchaToken);
      if (error) throw error;
      setMessage({
        text: 'Verification email resent. Check your inbox (and spam).',
        type: 'success',
      });
      setResendCooldown(60);
      const timer = setInterval(() => {
        setResendCooldown((prev) => {
          if (prev <= 1) {
            clearInterval(timer);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } catch (error) {
      setMessage({ text: error.message, type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-card">
      <div className="auth-header">
        {!isPageVariant && (
          <div className="auth-logo">
            <span className="logo-icon">📄</span>
            <span className="logo-text">DocChat</span>
          </div>
        )}
        <h1 className="auth-title">{mode === 'forgot' ? 'Reset Password' : isLogin ? 'Welcome back' : isPageVariant ? 'Create your account' : 'Create Account'}</h1>
        <p className="auth-subtitle">
          {mode === 'forgot'
            ? 'We will email you a link to choose a new password'
            : isLogin
              ? 'Sign in to continue to your documents.'
              : isPageVariant
                ? 'Start asking questions about your documents.'
                : 'Sign up to start analyzing your documents'}
        </p>
      </div>

      <form className="auth-form" onSubmit={handleAuth} noValidate>
        {!isLogin && (
          <div className="form-row">
            <div className="form-group">
              <label htmlFor="first-name" className="form-label">{isPageVariant ? 'First name' : 'First Name'}</label>
              <input
                id="first-name"
                className={`auth-input${errors.firstName ? ' auth-input-error' : ''}`}
                type="text"
                placeholder="Jane"
                value={firstName}
                onChange={(e) => { setFirstName(e.target.value); clearError('firstName'); }}
                autoComplete="given-name"
                aria-invalid={errors.firstName ? 'true' : undefined}
                aria-describedby={errors.firstName ? 'first-name-error' : undefined}
              />
              <FieldError id="first-name-error" error={errors.firstName} />
            </div>

            <div className="form-group">
              <label htmlFor="last-name" className="form-label">{isPageVariant ? 'Last name' : 'Last Name'}</label>
              <input
                id="last-name"
                className={`auth-input${errors.lastName ? ' auth-input-error' : ''}`}
                type="text"
                placeholder="Smith"
                value={lastName}
                onChange={(e) => { setLastName(e.target.value); clearError('lastName'); }}
                autoComplete="family-name"
                aria-invalid={errors.lastName ? 'true' : undefined}
                aria-describedby={errors.lastName ? 'last-name-error' : undefined}
              />
              <FieldError id="last-name-error" error={errors.lastName} />
            </div>
          </div>
        )}

        <div className="form-group">
          <label htmlFor="email" className="form-label">{isPageVariant ? 'Email address' : 'Email Address'}</label>
          <input
            id="email"
            className={`auth-input${errors.email ? ' auth-input-error' : ''}`}
            type="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => { setEmail(e.target.value); clearError('email'); }}
            autoComplete="email"
            aria-invalid={errors.email ? 'true' : undefined}
            aria-describedby={errors.email ? 'email-error' : undefined}
          />
          <FieldError id="email-error" error={errors.email} />
        </div>

        {mode !== 'forgot' && (
        <PasswordField
          id="password"
          label="Password"
          value={password}
          onChange={(e) => { setPassword(e.target.value); clearError('password'); }}
          autoComplete={isLogin ? 'current-password' : 'new-password'}
          error={errors.password}
          hint={!isLogin ? (isPageVariant ? 'Must be at least 8 characters.' : 'Must be at least 8 characters') : undefined}
          show={showPassword}
          onToggleShow={() => setShowPassword((prev) => !prev)}
          placeholder={isSignInVariant ? 'Enter your password' : isPageVariant ? 'Create a password' : undefined}
          iconToggle={isPageVariant}
          labelAction={isSignInVariant && mode === 'login' ? (
            <button type="button" className="auth-forgot" onClick={() => switchMode('forgot')}>
              Forgot password?
            </button>
          ) : undefined}
        />
        )}

        {!isLogin && (
          <PasswordField
            id="confirm-password"
            label={isPageVariant ? 'Confirm password' : 'Confirm Password'}
            value={confirmPassword}
            onChange={(e) => { setConfirmPassword(e.target.value); clearError('confirmPassword'); }}
            autoComplete="new-password"
            placeholder={isPageVariant ? 'Confirm your password' : undefined}
            iconToggle={isPageVariant}
            error={errors.confirmPassword}
            show={showConfirmPassword}
            onToggleShow={() => setShowConfirmPassword((prev) => !prev)}
          />
        )}

        {message.text && (
          <div className={`auth-message ${message.type}`} role="status" aria-live="polite">
            <span className="message-icon">
              {message.type === 'success' ? '✓' : '⚠'}
            </span>
            {message.text}
          </div>
        )}

        <div className="auth-turnstile-slot">
          <Turnstile onToken={setCaptchaToken} />
        </div>
        <Button className="auth-button" type="submit" disabled={loading}>
          {loading ? (
            <>
              <span className="spinner"></span>
              Processing...
            </>
          ) : (
            mode === 'forgot' ? 'Send Reset Link' : isLogin ? 'Sign in' : isPageVariant ? 'Create account' : 'Create Account'
          )}
        </Button>
      </form>

      <div className="auth-footer">
        {isPageVariant ? (
          <>
            {mode === 'login' ? (
              <>
                <p className="auth-account-row">
                  Don&apos;t have an account?{' '}
                  <button type="button" className="auth-toggle-button" onClick={() => switchMode('signup')}>
                    Sign up
                  </button>
                </p>
                <button
                  type="button"
                  className="auth-toggle-button auth-resend"
                  onClick={handleResend}
                  disabled={loading || resendCooldown > 0}
                >
                  {resendCooldown > 0
                    ? `Resend verification (${resendCooldown}s)`
                    : 'Resend verification email'}
                </button>
              </>
            ) : (
              <p className="auth-account-row">
                Already have an account?{' '}
                <button type="button" className="auth-toggle-button" onClick={() => switchMode('login')}>
                  Sign in
                </button>
              </p>
            )}
            <PrivacyNotice className="privacy-notice-auth" animated />
            {onDemo && (
              <button type="button" className="auth-demo-button" onClick={onDemo}>
                {demoIcon}
                Try the guided demo, no sign-in needed
              </button>
            )}
          </>
        ) : (
          <>
            {mode === 'login' && (
              <div className="auth-secondary-actions">
                <button type="button" className="auth-toggle-button" onClick={() => switchMode('forgot')}>
                  Forgot password?
                </button>
                <button
                  type="button"
                  className="auth-toggle-button"
                  onClick={handleResend}
                  disabled={loading || resendCooldown > 0}
                >
                  {resendCooldown > 0
                    ? `Resend verification (${resendCooldown}s)`
                    : 'Resend verification email'}
                </button>
              </div>
            )}
            <p className="auth-toggle-text">
              {mode === 'forgot'
                ? 'Remembered it?'
                : isLogin
                  ? "Don't have an account?"
                  : 'Already have an account?'}
            </p>
            <button
              type="button"
              className="auth-toggle-button"
              onClick={() => switchMode()}
            >
              {isLogin ? 'Sign Up' : 'Sign In'}
            </button>
            <PrivacyNotice className="privacy-notice-auth" />
          </>
        )}
      </div>
    </div>
  );
}

export default Auth;
