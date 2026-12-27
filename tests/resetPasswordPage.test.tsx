// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const updateUser = vi.fn();
vi.mock('../src/supabaseClient.ts', () => ({
  default: {
    auth: {
      signInWithPassword: vi.fn().mockResolvedValue({ error: null }),
      signUp: vi.fn().mockResolvedValue({ error: null }),
      resetPasswordForEmail: vi.fn().mockResolvedValue({ error: null }),
      resend: vi.fn().mockResolvedValue({ error: null }),
      updateUser: (...args: unknown[]) => updateUser(...args),
    },
  },
}));

import { ResetPasswordPage } from '../src/components/SignInPage.tsx';
import { recoveryLinkState } from '../src/components/PasswordRecovery.tsx';

const css = readFileSync('src/styles/signin.css', 'utf8');

beforeEach(() => {
  localStorage.clear();
  document.documentElement.dataset.theme = 'light';
  window.history.replaceState(null, '', '/reset-password');
  updateUser.mockReset().mockResolvedValue({ error: null });
});
afterEach(() => cleanup());

function renderPage(props = {}) {
  return render(
    <ResetPasswordPage
      onBackHome={vi.fn()}
      onDemo={vi.fn()}
      onModeChange={vi.fn()}
      onDone={vi.fn()}
      onSignIn={vi.fn()}
      onRequestNewLink={vi.fn()}
      hasSession
      {...props}
    />,
  );
}

describe('reset password page', () => {
  it('renders the shared split layout and approved form', () => {
    const { container } = renderPage();
    expect(container.querySelector('.si-page.si-page-reset')).toBeTruthy();
    expect(screen.getByText('Your documents.')).toBeTruthy();
    expect(screen.getByText(/Sample Tenancy Agreement/)).toBeTruthy();
    expect(container.querySelector('.auth-state-icon svg')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Choose a new password' })).toBeTruthy();
    expect(screen.getByText('Create a new password to securely access your DocChat account.')).toBeTruthy();
    const next = screen.getByLabelText<HTMLInputElement>('New password');
    const confirm = screen.getByLabelText<HTMLInputElement>('Confirm new password');
    expect(next.placeholder).toBe('Create a new password');
    expect(confirm.placeholder).toBe('Re-enter your new password');
    expect(next.autocomplete).toBe('new-password');
    expect(confirm.autocomplete).toBe('new-password');
    expect(screen.getByText('At least 8 characters')).toBeTruthy();
    expect(screen.getByText('Passwords must match')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Update password' })).toBeTruthy();
    expect(screen.getByText(/Remember your password\?/)).toBeTruthy();
    expect(screen.queryByText('Learn faster.')).toBeNull();
  });

  it('visibility toggles are independent', () => {
    renderPage();
    const next = screen.getByLabelText<HTMLInputElement>('New password');
    const confirm = screen.getByLabelText<HTMLInputElement>('Confirm new password');
    fireEvent.click(screen.getByRole('button', { name: 'Show new password' }));
    expect(next.type).toBe('text');
    expect(confirm.type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: 'Show confirm new password' }));
    expect(confirm.type).toBe('text');
    fireEvent.click(screen.getByRole('button', { name: 'Hide new password' }));
    expect(next.type).toBe('password');
    expect(confirm.type).toBe('text');
  });

  it('validates empty, short and mismatching passwords without submitting', async () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Update password' }));
    expect(screen.getByText('Password is required.')).toBeTruthy();
    expect(screen.getByText('Please confirm your password.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'short' } });
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'different' } });
    expect(screen.getByText('Password must be at least 8 characters.')).toBeTruthy();
    expect(screen.getByText('Passwords do not match.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Update password' }));
    expect(updateUser).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'longenough1' } });
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'longenough1' } });
    expect(screen.getByText('At least 8 characters')).toBeTruthy();
    expect(screen.getByText('Passwords match')).toBeTruthy();
  });

  it('shows success only after a confirmed update, then redirects', async () => {
    const onDone = vi.fn();
    renderPage({ onDone });
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'longenough1' } });
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'longenough1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update password' }));
    expect(await screen.findByRole('heading', { name: 'Password updated' })).toBeTruthy();
    expect(updateUser).toHaveBeenCalledWith({ password: 'longenough1' });
    await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
  });

  it('failed update shows the auth error and no success', async () => {
    updateUser.mockResolvedValue({ error: new Error('New password should be different') });
    const onDone = vi.fn();
    renderPage({ onDone });
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'longenough1' } });
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'longenough1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update password' }));
    expect(await screen.findByText('New password should be different')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Password updated' })).toBeNull();
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Update password' })).toBeTruthy();
  });

  it('expired link offers a new link instead of the form', () => {
    window.history.replaceState(null, '', '/reset-password#error=access_denied&error_code=otp_expired');
    const onRequestNewLink = vi.fn();
    const onSignIn = vi.fn();
    renderPage({ hasSession: false, onRequestNewLink, onSignIn });
    expect(screen.getByRole('heading', { name: 'Reset link not valid' })).toBeTruthy();
    expect(screen.getByText('This reset link has expired or has already been used.')).toBeTruthy();
    expect(screen.queryByLabelText('New password')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Request a new link' }));
    expect(onRequestNewLink).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(onSignIn).toHaveBeenCalledOnce();
  });

  it('missing session without a token offers a new link', () => {
    renderPage({ hasSession: false });
    expect(screen.getByRole('heading', { name: 'Reset link not valid' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Request a new link' })).toBeTruthy();
  });

  it('token without a session yet shows verifying, not invalid', () => {
    window.history.replaceState(null, '', '/reset-password#access_token=x&type=recovery');
    renderPage({ hasSession: false });
    expect(screen.getByText('Verifying your reset link.')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Reset link not valid' })).toBeNull();
  });

  it('theme toggle persists the shared preference', () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Switch to dark mode' }));
    expect(localStorage.getItem('docchat-theme')).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('recoveryLinkState parses token and error links', () => {
    expect(recoveryLinkState({ hash: '#access_token=x&type=recovery', search: '' }))
      .toEqual({ hasToken: true, linkError: '' });
    expect(recoveryLinkState({ hash: '#error_code=otp_expired', search: '' }).linkError)
      .toMatch(/expired/);
    expect(recoveryLinkState({ hash: '', search: '' }))
      .toEqual({ hasToken: false, linkError: '' });
  });

  it('css reserves hint and message space with themed state colours', () => {
    expect(css).toMatch(/\.si-page \.reset-hint \{[^}]*min-height: 19px;/s);
    expect(css).toMatch(/\.si-page \.reset-hint\.good \{ color: var\(--success\); \}/);
    expect(css).toMatch(/\.si-page \.reset-hint\.bad \{ color: var\(--destructive\); \}/);
    expect(css).toMatch(/\.si-page \.reset-message-slot \{[^}]*min-height: 20px;/s);
    expect(css).toMatch(/\.si-page \.auth-input \{[^}]*height: 44px;[^}]*font-size: 14px;[^}]*font-weight: 400;/s);
  });
});
