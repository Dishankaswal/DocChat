import { useState } from 'react';
import supabase from '../supabaseClient';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateAuthForm({ isLogin, firstName, lastName, email, password, confirmPassword }) {
  const errors = {};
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
}) {
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className="form-group">
      <label htmlFor={id} className="form-label">{label}</label>
      <div className="password-field">
        <input
          id={id}
          className={`auth-input${error ? ' auth-input-error' : ''}`}
          type={show ? 'text' : 'password'}
          placeholder="••••••••"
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
          {show ? 'Hide' : 'Show'}
        </button>
      </div>
      {hint && !error && <p className="form-hint" id={hintId}>{hint}</p>}
      <FieldError id={errorId} error={error} />
    </div>
  );
}

function Auth() {
  const [isLogin, setIsLogin] = useState(true);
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

  const clearError = (field) => {
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const switchMode = () => {
    setIsLogin((prev) => !prev);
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

    setLoading(true);
    setMessage({ text: '', type: '' });

    try {
      if (isLogin) {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        setMessage({ text: 'Login successful!', type: 'success' });
      } else {
        const trimmedFirstName = firstName.trim();
        const trimmedLastName = lastName.trim();
        const { error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              first_name: trimmedFirstName,
              last_name: trimmedLastName,
              full_name: `${trimmedFirstName} ${trimmedLastName}`,
            },
          },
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

  return (
    <div className="auth-card">
      <div className="auth-header">
        <div className="auth-logo">
          <span className="logo-icon">📄</span>
          <span className="logo-text">DocChat</span>
        </div>
        <h1 className="auth-title">{isLogin ? 'Welcome Back' : 'Create Account'}</h1>
        <p className="auth-subtitle">
          {isLogin
            ? 'Sign in to continue to your documents'
            : 'Sign up to start analyzing your documents'}
        </p>
      </div>

      <form className="auth-form" onSubmit={handleAuth} noValidate>
        {!isLogin && (
          <div className="form-row">
            <div className="form-group">
              <label htmlFor="first-name" className="form-label">First Name</label>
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
              <label htmlFor="last-name" className="form-label">Last Name</label>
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
          <label htmlFor="email" className="form-label">Email Address</label>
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

        <PasswordField
          id="password"
          label="Password"
          value={password}
          onChange={(e) => { setPassword(e.target.value); clearError('password'); }}
          autoComplete={isLogin ? 'current-password' : 'new-password'}
          error={errors.password}
          hint={!isLogin ? 'Must be at least 8 characters' : undefined}
          show={showPassword}
          onToggleShow={() => setShowPassword((prev) => !prev)}
        />

        {!isLogin && (
          <PasswordField
            id="confirm-password"
            label="Confirm Password"
            value={confirmPassword}
            onChange={(e) => { setConfirmPassword(e.target.value); clearError('confirmPassword'); }}
            autoComplete="new-password"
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

        <button className="auth-button" type="submit" disabled={loading}>
          {loading ? (
            <>
              <span className="spinner"></span>
              Processing...
            </>
          ) : (
            isLogin ? 'Sign In' : 'Create Account'
          )}
        </button>
      </form>

      <div className="auth-footer">
        <p className="auth-toggle-text">
          {isLogin ? "Don't have an account?" : 'Already have an account?'}
        </p>
        <button
          type="button"
          className="auth-toggle-button"
          onClick={switchMode}
        >
          {isLogin ? 'Sign Up' : 'Sign In'}
        </button>
      </div>
    </div>
  );
}

export default Auth;
