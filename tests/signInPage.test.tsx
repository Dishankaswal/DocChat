// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('../src/supabaseClient.ts', () => ({
  default: {
    auth: {
      signInWithPassword: vi.fn().mockResolvedValue({ error: null }),
      signUp: vi.fn().mockResolvedValue({ error: null }),
      resetPasswordForEmail: vi.fn().mockResolvedValue({ error: null }),
      resend: vi.fn().mockResolvedValue({ error: null }),
    },
  },
}));

import SignInPage from '../src/components/SignInPage.tsx';
import { must } from './helpers/dom.ts';

const css = readFileSync('src/styles/signin.css', 'utf8');
const tokens = readFileSync('src/styles/design-system.css', 'utf8');

function ruleBody(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`(?:^|\\n)${escaped} \\{([^}]*)\\}`));
  expect(match, `missing CSS rule for ${selector}`).not.toBeNull();
  return match?.[1] ?? '';
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.dataset.theme = 'light';
});

afterEach(() => {
  cleanup();
  document.head.querySelectorAll('style[data-signin-test]').forEach((el) => el.remove());
});

describe('sign-in page', () => {
  it('renders split layout with sample citation that expands and closes', () => {
    render(<SignInPage onBackHome={vi.fn()} onDemo={vi.fn()} onModeChange={vi.fn()} />);
    expect(screen.getByText('Your documents.')).toBeTruthy();
    expect(screen.getByText('Backed by sources.')).toBeTruthy();
    expect(screen.getByText(/Sample Tenancy Agreement/)).toBeTruthy();
    expect(screen.getAllByText(/ends on/).length).toBeGreaterThan(0);
    const citation = screen.getByRole('button', { name: 'Toggle citation 1 source' });
    expect(citation.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Close source preview' }));
    expect(screen.queryByText('3. Term')).toBeNull();
    fireEvent.click(citation);
    expect(screen.getByText('3. Term')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeTruthy();
    expect(screen.getByLabelText('Email address')).toBeTruthy();
    expect(screen.getByLabelText('Password')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Forgot password?' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sign up' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Resend verification email' })).toBeTruthy();
    expect(screen.getByText(/Privacy & how your documents/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Try the guided demo/ })).toBeTruthy();
  });

  it('back home, demo and mode navigation fire', () => {
    const onBackHome = vi.fn();
    const onDemo = vi.fn();
    const onModeChange = vi.fn();
    render(<SignInPage onBackHome={onBackHome} onDemo={onDemo} onModeChange={onModeChange} />);
    fireEvent.click(screen.getByRole('button', { name: /Back to home/ }));
    expect(onBackHome).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: /Try the guided demo/ }));
    expect(onDemo).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }));
    expect(onModeChange).toHaveBeenCalledWith('forgot');
  });

  it('sign up navigation fires', () => {
    const onModeChange = vi.fn();
    render(<SignInPage onBackHome={vi.fn()} onDemo={vi.fn()} onModeChange={onModeChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign up' }));
    expect(onModeChange).toHaveBeenCalledWith('signup');
  });

  it('theme toggle persists the shared preference', () => {
    render(<SignInPage onBackHome={vi.fn()} onDemo={vi.fn()} onModeChange={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Switch to dark mode' }));
    expect(localStorage.getItem('docchat-theme')).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    fireEvent.click(screen.getByRole('button', { name: 'Switch to light mode' }));
    expect(localStorage.getItem('docchat-theme')).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('password visibility toggles with icon button', () => {
    render(<SignInPage onBackHome={vi.fn()} onDemo={vi.fn()} onModeChange={vi.fn()} />);
    const password = screen.getByLabelText<HTMLInputElement>('Password');
    expect(password.type).toBe('password');
    expect(password.placeholder).toBe('Enter your password');
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(password.type).toBe('text');
    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(password.type).toBe('password');
  });

  it('reserves Turnstile space and reuses landing cursor and fluid', () => {
    const { container } = render(
      <SignInPage onBackHome={vi.fn()} onDemo={vi.fn()} onModeChange={vi.fn()} />,
    );
    expect(container.querySelector('.auth-turnstile-slot')).toBeTruthy();
    expect(ruleBody('.si-page .auth-turnstile-slot')).toContain('min-height: 65px');
    // Fluid canvas is lifted to the shared public shell in App so it
    // persists across landing <-> sign-in; the page itself has none.
    expect(container.querySelector('.lp-fluid')).toBeNull();
    expect(css).toContain('cursor: url');
    expect(css).toContain('.si-ripple');
    // Native text cursor in fields and Turnstile, guards preserved.
    expect(css).toContain('.si-page input');
    expect(css).toContain('cursor: text');
    expect(css).toContain('.turnstile-widget');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain('@media (hover: none), (pointer: coarse)');
  });
  it('privacy disclosure expands downwards without re-centring the form', () => {
    const { container } = render(
      <SignInPage onBackHome={vi.fn()} onDemo={vi.fn()} onModeChange={vi.fn()} />,
    );
    const toggle = screen.getByRole<HTMLButtonElement>('button', {
      name: /Privacy & how your documents are handled/,
    });
    expect(toggle.type).toBe('button');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    const body = must(container.querySelector('.privacy-notice-animated'));
    expect(body).toBeTruthy();
    expect(toggle.getAttribute('aria-controls')).toBe(body.id);
    expect(body.getAttribute('aria-hidden')).toBe('true');
    // Repeated open and close keeps state and content consistent.
    for (const expected of ['true', 'false', 'true', 'false']) {
      fireEvent.click(toggle);
      expect(toggle.getAttribute('aria-expanded')).toBe(expected);
      expect(body.classList.contains('is-open')).toBe(expected === 'true');
      expect(body.getAttribute('aria-hidden')).toBe(expected === 'true' ? 'false' : 'true');
      expect(body.querySelectorAll('li')).toHaveLength(3);
    }
    // The form and intro panel anchor to the top with viewport-based
    // padding instead of centring, so growing content below the
    // disclosure cannot shift the heading, inputs or left panel.
    const formArea = ruleBody('.si-form-area');
    expect(formArea).toContain('align-items: flex-start');
    expect(formArea).not.toContain('align-items: center');
    expect(formArea).toContain('padding: clamp(32px, 8vh, 80px) 36px 40px');
    expect(formArea).not.toContain('transition');
    const intro = ruleBody('.si-intro');
    expect(intro).toContain('align-items: flex-start');
    expect(intro).not.toContain('align-items: center');
    expect(intro).not.toContain('transition');
    expect(ruleBody('.si-form-wrap')).not.toContain('transition');
    // Scrollbar appearance cannot shift the layout sideways.
    expect(css).toContain('html:has(.si-page) { scrollbar-gutter: stable; }');
    // Smooth 220ms expansion and chevron rotation, reduced-motion safe.
    const animated = ruleBody('.si-page .privacy-notice-animated');
    expect(animated).toContain('grid-template-rows: 0fr');
    expect(animated).toContain('transition: grid-template-rows var(--motion-slow) var(--ease-standard)');
    expect(ruleBody('.si-page .privacy-notice-animated.is-open')).toContain(
      'grid-template-rows: 1fr',
    );
    expect(ruleBody('.si-page .privacy-notice-chevron')).toContain(
      'transition: transform var(--motion-slow) var(--ease-standard)',
    );
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
  });
});

describe('sign-in input typography', () => {
  it('email and password share identical computed typography', () => {
    const style = document.createElement('style');
    style.dataset.signinTest = 'true';
    style.textContent = `${tokens}\n${css}`;
    document.head.appendChild(style);
    render(<SignInPage onBackHome={vi.fn()} onDemo={vi.fn()} onModeChange={vi.fn()} />);
    const email = getComputedStyle(screen.getByLabelText('Email address'));
    const password = getComputedStyle(screen.getByLabelText('Password'));
    for (const prop of ['fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'height', 'borderRadius'] as const) {
      expect(password[prop], prop).toBe(email[prop]);
    }
    expect(email.fontSize).toBe('14px');
    expect(email.fontWeight).toBe('400');
    expect(email.height).toBe('44px');
    const label = getComputedStyle(screen.getByText('Email address'));
    expect(label.fontWeight).toBe('600');
  });

  it('placeholder and autofill rules pin the same typography', () => {
    const placeholder = ruleBody('.si-page .auth-input::placeholder');
    expect(placeholder).toContain('font-size: 14px');
    expect(placeholder).toContain('font-weight: 400');
    expect(placeholder).toContain('color: var(--si-muted)');
    expect(css).toContain('.si-page .auth-input:-webkit-autofill');
    expect(css).toContain('-webkit-text-fill-color: var(--si-text)');
    const input = ruleBody('.si-page .auth-input');
    expect(input).toContain('height: 44px');
    expect(input).toContain('border-radius: 8px');
    expect(input).toContain('padding: 0 12px');
    expect(ruleBody('.si-form-wrap')).toContain('max-width: 365px');
    expect(ruleBody('.si-main')).toContain('grid-template-columns: 1.12fr 1fr');
  });
});
