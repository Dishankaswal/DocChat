import { useState } from 'react';
import { Button } from './ui';
import { authRepository } from '../data/authRepository';

// Shown after a password-reset email link lands back on the app
// (Supabase PASSWORD_RECOVERY event / type=recovery in the URL).
function PasswordRecovery({ onDone }) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState({ text: '', type: '' });

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (password.length < 8) {
      setMessage({ text: 'Password must be at least 8 characters.', type: 'error' });
      return;
    }
    if (password !== confirmPassword) {
      setMessage({ text: 'Passwords do not match.', type: 'error' });
      return;
    }
    setLoading(true);
    try {
      const { error } = await authRepository.updatePassword(password);
      if (error) throw error;
      setMessage({ text: 'Password updated. You are signed in.', type: 'success' });
      onDone?.();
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
        <h1 className="auth-title">Choose a New Password</h1>
        <p className="auth-subtitle">Must be at least 8 characters</p>
      </div>
      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <div className="form-group">
          <label htmlFor="new-password" className="form-label">New Password</label>
          <input
            id="new-password"
            className="auth-input"
            type="password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
          />
        </div>
        <div className="form-group">
          <label htmlFor="confirm-new-password" className="form-label">Confirm New Password</label>
          <input
            id="confirm-new-password"
            className="auth-input"
            type="password"
            placeholder="••••••••"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            autoComplete="new-password"
          />
        </div>
        {message.text && (
          <div className={`auth-message ${message.type}`} role="status" aria-live="polite">
            <span className="message-icon">{message.type === 'success' ? '✓' : '⚠'}</span>
            {message.text}
          </div>
        )}
        <Button className="auth-button" type="submit" disabled={loading}>
          {loading ? 'Processing...' : 'Update Password'}
        </Button>
      </form>
    </div>
  );
}

export default PasswordRecovery;
