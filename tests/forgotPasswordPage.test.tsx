// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const resetPasswordForEmail = vi.fn();
vi.mock('../src/supabaseClient.ts', () => ({
  default: {
    auth: {
      signInWithPassword: vi.fn().mockResolvedValue({ error: null }),
      signUp: vi.fn().mockResolvedValue({ error: null }),
      resetPasswordForEmail: (...args: unknown[]) => resetPasswordForEmail(...args),
      resend: vi.fn().mockResolvedValue({ error: null }),
    },
  },
}));

import { ForgotPasswordPage } from '../src/components/SignInPage.tsx';

const css = readFileSync('src/styles/signin.css', 'utf8');

beforeEach(() => {
  localStorage.clear();
  document.documentElement.dataset.theme = 'light';
  resetPasswordForEmail.mockReset().mockResolvedValue({ error: null });
});
afterEach(() => cleanup());

function renderPage(props = {}) {
  return render(
    <ForgotPasswordPage onBackHome={vi.fn()} onDemo={vi.fn()} onModeChange={vi.fn()} {...props} />,
  );
}

describe('forgot password page', () => {
  it('renders the shared split layout and approved form', () => {
    const { container } = renderPage();
    expect(container.querySelector('.si-page.si-page-forgot')).toBeTruthy();
    expect(screen.getByText('Your documents.')).toBeTruthy();
    expect(screen.getByText(/Sample Tenancy Agreement/)).toBeTruthy();
    expect(container.querySelector('.auth-state-icon svg')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Forgot your password?' })).toBeTruthy();
    expect(screen.getByText(
      "Enter the email address associated with your account and we'll send you a link to reset your password.",
    )).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Email address').placeholder).toBe('you@example.com');
    expect(screen.queryByLabelText('Password')).toBeNull();
    expect(container.querySelector('.auth-turnstile-slot')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Send reset link' })).toBeTruthy();
    expect(screen.getByText(/Remember your password\?/)).toBeTruthy();
    expect(screen.queryByText(/Remembered it/)).toBeNull();
    expect(screen.getByText(/Privacy & how your documents/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Try the guided demo/ })).toBeTruthy();
    expect(screen.queryByText('Learn faster.')).toBeNull();
  });

  it('sign-in, back home and demo navigation fire', () => {
    const onBackHome = vi.fn();
    const onDemo = vi.fn();
    const onModeChange = vi.fn();
    renderPage({ onBackHome, onDemo, onModeChange });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(onModeChange).toHaveBeenCalledWith('login');
    fireEvent.click(screen.getByRole('button', { name: /Back to home/ }));
    expect(onBackHome).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: /Try the guided demo/ }));
    expect(onDemo).toHaveBeenCalledOnce();
  });

  it('shows confirmation only after a successful real request, then can use a different email', async () => {
    renderPage();
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'jane@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }));
    await waitFor(() => expect(resetPasswordForEmail).toHaveBeenCalledOnce());
    expect(resetPasswordForEmail).toHaveBeenCalledWith('jane@example.com', {
      redirectTo: window.location.origin,
    });
    expect(await screen.findByRole('heading', { name: 'Check your inbox' })).toBeTruthy();
    expect(screen.getByText(
      "If an account exists for that email address, you'll receive a link to choose a new password.",
    )).toBeTruthy();
    expect(screen.getByText(/spam or junk folder/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Back to sign in' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Use a different email' }));
    expect(screen.getByRole('heading', { name: 'Forgot your password?' })).toBeTruthy();
    expect(screen.getByLabelText('Email address')).toBeTruthy();
  });

  it('does not show confirmation when the request fails', async () => {
    resetPasswordForEmail.mockResolvedValue({ error: new Error('Rate limit exceeded') });
    renderPage();
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'jane@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }));
    expect(await screen.findByText('Rate limit exceeded')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Check your inbox' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Send reset link' })).toBeTruthy();
  });

  it('validates the email before requesting', async () => {
    renderPage();
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'not-an-email' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }));
    expect(await screen.findByText('Enter a valid email address.')).toBeTruthy();
    expect(resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it('theme toggle persists the shared preference', () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Switch to dark mode' }));
    expect(localStorage.getItem('docchat-theme')).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('privacy disclosure expands with the animated anchored variant', () => {
    const { container } = renderPage();
    const toggle = screen.getByRole('button', { name: /Privacy & how your documents/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('.privacy-notice-animated.is-open')).toBeTruthy();
  });

  it('css keeps 44px/8px controls, tinted icon and 250ms state transition', () => {
    expect(css).toMatch(/\.si-page \.auth-input \{[^}]*height: 44px;[^}]*border-radius: 8px;[^}]*font-size: 14px;[^}]*font-weight: 400;/s);
    expect(css).toMatch(/\.si-page \.auth-state-icon \{[^}]*background: var\(--si-tint\);[^}]*color: var\(--si-accent-text\);/s);
    expect(css).toMatch(/\.si-page \.auth-state-enter \{ animation: si-state-enter var\(--motion-panel\) var\(--ease-standard\) both; \}/);
    expect(css).toMatch(/scrollbar-gutter: stable/);
  });
});
