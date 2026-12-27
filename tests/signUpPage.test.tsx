// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const signUp = vi.fn().mockResolvedValue({ error: null });
vi.mock('../src/supabaseClient.ts', () => ({
  default: {
    auth: {
      signInWithPassword: vi.fn().mockResolvedValue({ error: null }),
      signUp: (...args: unknown[]) => signUp(...args),
      resetPasswordForEmail: vi.fn().mockResolvedValue({ error: null }),
      resend: vi.fn().mockResolvedValue({ error: null }),
    },
  },
}));

import { SignUpPage } from '../src/components/SignInPage.tsx';
import { must } from './helpers/dom.ts';

const css = readFileSync('src/styles/signin.css', 'utf8');
const tokens = readFileSync('src/styles/design-system.css', 'utf8');

beforeEach(() => {
  localStorage.clear();
  document.documentElement.dataset.theme = 'light';
  signUp.mockClear();
});
afterEach(() => {
  cleanup();
  document.head.querySelectorAll('style[data-signup-test]').forEach((el) => el.remove());
});

function renderPage(props = {}) {
  return render(
    <SignUpPage onBackHome={vi.fn()} onDemo={vi.fn()} onModeChange={vi.fn()} {...props} />,
  );
}

describe('sign-up page', () => {
  it('renders the shared split layout and approved form', () => {
    const { container } = renderPage();
    expect(container.querySelector('.si-page.si-page-signup')).toBeTruthy();
    expect(screen.getByText('Your documents.')).toBeTruthy();
    expect(screen.getByText('Backed by sources.')).toBeTruthy();
    expect(screen.getByText(/Sample Tenancy Agreement/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Create your account' })).toBeTruthy();
    expect(screen.getByText('Start asking questions about your documents.')).toBeTruthy();
    // First and last name sit side by side in one row.
    const first = screen.getByLabelText<HTMLInputElement>('First name');
    const last = screen.getByLabelText<HTMLInputElement>('Last name');
    expect(first.closest('.form-row')).toBeTruthy();
    expect(first.closest('.form-row')).toBe(last.closest('.form-row'));
    expect(first.placeholder).toBe('Jane');
    expect(last.placeholder).toBe('Smith');
    expect(screen.getByLabelText<HTMLInputElement>('Email address').placeholder).toBe('you@example.com');
    expect(screen.getByLabelText<HTMLInputElement>('Password').placeholder).toBe('Create a password');
    expect(screen.getByText('Must be at least 8 characters.')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Confirm password').placeholder).toBe('Confirm your password');
    expect(container.querySelector('.auth-turnstile-slot')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create account' })).toBeTruthy();
    expect(screen.getByText(/Already have an account/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy();
    expect(screen.getByText(/Privacy & how your documents/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Try the guided demo/ })).toBeTruthy();
    // No ocean hero or glass card copy from the old page.
    expect(screen.queryByText('Learn faster.')).toBeNull();
  });

  it('back home, demo, sign-in and citation navigation fire', () => {
    const onBackHome = vi.fn();
    const onDemo = vi.fn();
    const onModeChange = vi.fn();
    renderPage({ onBackHome, onDemo, onModeChange });
    fireEvent.click(screen.getByRole('button', { name: /Back to home/ }));
    expect(onBackHome).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: /Try the guided demo/ }));
    expect(onDemo).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(onModeChange).toHaveBeenCalledWith('login');
    const citation = screen.getByRole('button', { name: 'Toggle citation 1 source' });
    fireEvent.click(screen.getByRole('button', { name: 'Close source preview' }));
    expect(screen.queryByText('3. Term')).toBeNull();
    fireEvent.click(citation);
    expect(screen.getByText('3. Term')).toBeTruthy();
  });

  it('theme toggle persists the shared preference', () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Switch to dark mode' }));
    expect(localStorage.getItem('docchat-theme')).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    fireEvent.click(screen.getByRole('button', { name: 'Switch to light mode' }));
    expect(localStorage.getItem('docchat-theme')).toBe('light');
  });

  it('password and confirm visibility toggle independently', () => {
    renderPage();
    const password = screen.getByLabelText<HTMLInputElement>('Password');
    const confirm = screen.getByLabelText<HTMLInputElement>('Confirm password');
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(password.type).toBe('text');
    expect(confirm.type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: 'Show confirm password' }));
    expect(confirm.type).toBe('text');
    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(password.type).toBe('password');
    expect(confirm.type).toBe('text');
  });

  it('validation blocks mismatched and short passwords', async () => {
    renderPage();
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Jane' } });
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Smith' } });
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'jane@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'short' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'different' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('Password must be at least 8 characters.')).toBeTruthy();
    expect(screen.getByText('Passwords do not match.')).toBeTruthy();
    expect(signUp).not.toHaveBeenCalled();
  });

  it('valid submission registers with names and shows confirmation message', async () => {
    renderPage();
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Jane' } });
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Smith' } });
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'jane@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'long-enough' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'long-enough' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() => expect(signUp).toHaveBeenCalledOnce());
    expect(signUp.mock.calls[0][0]).toMatchObject({
      email: 'jane@example.com',
      password: 'long-enough',
      options: { data: { first_name: 'Jane', last_name: 'Smith' } },
    });
    expect(await screen.findByText(/Check your email for confirmation/)).toBeTruthy();
  });

  it('privacy disclosure expands downwards with the sign-in behaviour', () => {
    const { container } = renderPage();
    const toggle = screen.getByRole('button', {
      name: /Privacy & how your documents are handled/,
    });
    const body = must(container.querySelector('.privacy-notice-animated'));
    expect(body).toBeTruthy();
    for (const expected of ['true', 'false', 'true']) {
      fireEvent.click(toggle);
      expect(toggle.getAttribute('aria-expanded')).toBe(expected);
      expect(body.classList.contains('is-open')).toBe(expected === 'true');
    }
    // Same top-anchored layout rules as sign-in; compact sign-up
    // spacing keeps the anchor and adds no container transition.
    expect(css).toMatch(/\.si-page-signup \.si-form-area \{[^}]*padding: clamp\(24px, 4vh, 48px\)/);
    expect(css).not.toMatch(/\.si-page-signup[^{]*\{[^}]*align-items: center/);
    expect(css).toContain('html:has(.si-page) { scrollbar-gutter: stable; }');
  });

  it('every input shares identical computed typography', () => {
    const style = document.createElement('style');
    style.dataset.signupTest = 'true';
    style.textContent = `${tokens}\n${css}`;
    document.head.appendChild(style);
    renderPage();
    const fields = ['First name', 'Last name', 'Email address', 'Password', 'Confirm password']
      .map((label) => getComputedStyle(screen.getByLabelText(label)));
    for (const prop of ['fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'height', 'borderRadius'] as const) {
      for (const field of fields) expect(field[prop], prop).toBe(must(fields[0])[prop]);
    }
    expect(must(fields[0]).fontSize).toBe('14px');
    expect(must(fields[0]).fontWeight).toBe('400');
    expect(must(fields[0]).height).toBe('44px');
    expect(getComputedStyle(screen.getByText('First name')).fontWeight).toBe('600');
  });
});
