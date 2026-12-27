// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/supabaseClient.ts', () => ({
  default: {
    auth: {
      getSession: async () => ({ data: { session: null } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
      signOut: vi.fn(async () => {}),
    },
  },
}));

import App from '../src/App.tsx';
import { matchMediaMock, must } from './helpers/dom.ts';

beforeEach(() => {
  window.scrollTo = vi.fn();
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('landing, sign-in, sign-up, demo and forgot-password crossfade', () => {
  it('overlaps outgoing snapshot and incoming page, one persistent fluid canvas', async () => {
    window.history.replaceState(null, '', '/');
    const { container } = render(<App />);
    await screen.findByRole('button', { name: 'Sign in' });
    expect(container.querySelector('.page-enter')).toBeNull();
    expect(container.querySelector('.page-leaving')).toBeNull();
    const canvas = container.querySelector('.public-shell > .lp-fluid');
    expect(canvas).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Welcome back')).toBeTruthy();
    // Incoming fades in while the outgoing landing snapshot fades
    // out above it: both present at once, not a blink between pages.
    expect(container.querySelector('.si-page.page-enter')).toBeTruthy();
    const leaving = must(container.querySelector('.page-leaving-wrap .lp.page-leaving'));
    expect(leaving).toBeTruthy();
    expect(leaving.getAttribute('aria-hidden')).toBe('true');
    // Snapshot carries no ids and nothing focusable.
    expect(leaving.querySelectorAll('[id]')).toHaveLength(0);
    leaving.querySelectorAll('a, button').forEach((el) => {
      expect(el.getAttribute('tabindex')).toBe('-1');
    });
    // The very same canvas node survives: trail state is not reset.
    expect(container.querySelectorAll('.lp-fluid')).toHaveLength(1);
    expect(container.querySelector('.lp-fluid')).toBe(canvas);

    // Snapshot removes itself after the crossfade.
    await waitFor(
      () => expect(container.querySelector('.page-leaving')).toBeNull(),
      { timeout: 2000 },
    );

    fireEvent.click(screen.getByRole('button', { name: /Back to home/ }));
    await waitFor(() => expect(window.location.pathname).toBe('/'));
    expect(container.querySelector('.lp.page-enter')).toBeTruthy();
    expect(container.querySelector('.page-leaving-wrap .si-page.page-leaving')).toBeTruthy();
    expect(container.querySelector('.lp-fluid')).toBe(canvas);

    await waitFor(
      () => expect(container.querySelector('.page-leaving')).toBeNull(),
      { timeout: 2000 },
    );
    act(() => { window.history.back(); });
    await waitFor(() => expect(window.location.pathname).toBe('/signin'));
    expect(container.querySelector('.si-page.page-enter')).toBeTruthy();
    expect(container.querySelector('.lp-fluid')).toBe(canvas);
  });

  it('animates Get started to sign-up and back, one persistent canvas', async () => {
    window.history.replaceState(null, '', '/');
    const { container } = render(<App />);
    await screen.findByRole('button', { name: 'Sign in' });
    const canvas = container.querySelector('.public-shell > .lp-fluid');
    expect(canvas).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Get started' })[0]);
    expect(await screen.findByText('Create your account')).toBeTruthy();
    expect(window.location.pathname).toBe('/signup');
    expect(container.querySelector('.si-page-signup.page-enter')).toBeTruthy();
    expect(container.querySelector('.page-leaving-wrap .lp.page-leaving')).toBeTruthy();
    expect(container.querySelectorAll('.lp-fluid')).toHaveLength(1);
    expect(container.querySelector('.lp-fluid')).toBe(canvas);
    // Sign-up to sign-in crossfades too.
    await waitFor(
      () => expect(container.querySelector('.page-leaving')).toBeNull(),
      { timeout: 2000 },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Welcome back')).toBeTruthy();
    expect(container.querySelector('.si-page.page-enter')).toBeTruthy();
    expect(container.querySelector('.page-leaving-wrap .si-page-signup.page-leaving')).toBeTruthy();
    expect(container.querySelector('.lp-fluid')).toBe(canvas);
    // And sign-in back to sign-up via the account row.
    await waitFor(
      () => expect(container.querySelector('.page-leaving')).toBeNull(),
      { timeout: 2000 },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Sign up' }));
    expect(await screen.findByText('Create your account')).toBeTruthy();
    expect(container.querySelector('.si-page-signup.page-enter')).toBeTruthy();
    expect(container.querySelector('.lp-fluid')).toBe(canvas);
    // Back to home from sign-up, then browser back returns to sign-up.
    await waitFor(
      () => expect(container.querySelector('.page-leaving')).toBeNull(),
      { timeout: 2000 },
    );
    fireEvent.click(screen.getByRole('button', { name: /Back to home/ }));
    await waitFor(() => expect(window.location.pathname).toBe('/'));
    expect(container.querySelector('.lp.page-enter')).toBeTruthy();
    expect(container.querySelector('.page-leaving-wrap .si-page-signup.page-leaving')).toBeTruthy();
    expect(container.querySelector('.lp-fluid')).toBe(canvas);
    await waitFor(
      () => expect(container.querySelector('.page-leaving')).toBeNull(),
      { timeout: 2000 },
    );
    act(() => { window.history.back(); });
    await waitFor(() => expect(window.location.pathname).toBe('/signup'));
    expect(container.querySelector('.si-page-signup.page-enter')).toBeTruthy();
    expect(container.querySelector('.lp-fluid')).toBe(canvas);
  });

  it('reduced motion navigates instantly with no snapshot', async () => {
    const original = window.matchMedia;
    window.matchMedia = matchMediaMock((query) => query.includes('prefers-reduced-motion'));
    try {
      window.history.replaceState(null, '', '/');
      const { container } = render(<App />);
      fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
      expect(await screen.findByText('Welcome back')).toBeTruthy();
      expect(container.querySelector('.page-enter')).toBeNull();
      expect(container.querySelector('.page-leaving')).toBeNull();
    } finally {
      window.matchMedia = original;
    }
  });

  it('moves focus to the heading for keyboard navigation only', async () => {
    window.history.replaceState(null, '', '/');
    render(<App />);
    const signIn = await screen.findByRole('button', { name: 'Sign in' });
    signIn.focus();
    fireEvent.keyDown(window, { key: 'Enter' });
    fireEvent.click(signIn);
    expect(await screen.findByText('Welcome back')).toBeTruthy();
    await waitFor(() => expect(document.activeElement?.classList.contains('si-hero')).toBe(true));
  });

  it('crossfade CSS: constant theme background, 300ms overlap, no white flash', () => {
    const css = readFileSync('src/styles/design-system.css', 'utf8');
    expect(css).toContain('html:has(.public-shell)');
    expect(css).toContain('background: var(--landing-background)');
    expect(css).toContain('scrollbar-gutter: stable');
    expect(css).toMatch(/\.page-enter \{\s*animation: page-crossfade-in var\(--motion-panel\)/);
    expect(css).toMatch(/\.page-leaving \{[^}]*animation: page-crossfade-out var\(--motion-panel\)/);
    expect(css).toMatch(/\.public-shell > \.lp,[\s\S]*?\.public-shell > \.gd-page,[\s\S]*?\.page-leaving-wrap > \.gd-page \{\s*background: transparent;/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.page-enter, \.page-leaving \{ animation: none; \}/);
    // Outgoing page holds while the incoming page fades in beneath.
    expect(css).toMatch(/@keyframes page-crossfade-out \{\s*0% \{ opacity: 1; \}\s*35% \{ opacity: 1; \}\s*100% \{ opacity: 0; \}/);
    // Sign-in header inner mirrors the landing nav inner container
    // exactly so the logo holds still; percentage header padding
    // left it at the 32px floor on wide screens.
    const signinCss = readFileSync('src/styles/signin.css', 'utf8');
    const landingCss = readFileSync('src/components/LandingPage.css', 'utf8');
    expect(landingCss).toContain('.lp-nav-inner { width: min(1200px, 100% - 64px); margin-inline: auto; height: 68px;');
    expect(signinCss).toMatch(/\.si-header-inner \{\s*width: min\(1200px, 100% - 64px\);\s*margin-inline: auto;\s*height: 68px;/);
    expect(signinCss).not.toContain('max(32px, calc((100% - 1200px) / 2))');
    // Brand font beats the .si-page button reset.
    expect(signinCss).toMatch(/\.si-page \.si-brand \{[^}]*font-size: 18px;/);
  });

  it('renders the snapshot in the same commit as the incoming page', async () => {
    window.history.replaceState(null, '', '/');
    const { container } = render(<App />);
    await screen.findByRole('button', { name: 'Sign in' });
    const shell = container.querySelector('.public-shell');
    const canvas = container.querySelector('.lp-fluid');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    // No await: both pages must already overlap in this commit, not
    // appear a frame later from an effect.
    expect(container.querySelector('.si-page.page-enter')).toBeTruthy();
    expect(container.querySelector('.page-leaving-wrap .lp.page-leaving')).toBeTruthy();
    expect(container.querySelector('.public-shell')).toBe(shell);
    expect(container.querySelector('.lp-fluid')).toBe(canvas);
    fireEvent.click(screen.getByRole('button', { name: /Back to home/ }));
    expect(container.querySelector('.lp.page-enter')).toBeTruthy();
    expect(container.querySelector('.page-leaving-wrap .si-page.page-leaving')).toBeTruthy();
    expect(container.querySelector('.public-shell')).toBe(shell);
    expect(container.querySelector('.lp-fluid')).toBe(canvas);
  });

  it('computed cascade: transparent snapshot, stacking, header container', async () => {
    const style = document.createElement('style');
    style.textContent = [
      readFileSync('src/styles/design-system.css', 'utf8'),
      readFileSync('src/components/LandingPage.css', 'utf8'),
      readFileSync('src/styles/signin.css', 'utf8'),
    ].join('\n');
    document.head.appendChild(style);
    try {
      window.history.replaceState(null, '', '/');
      const { container } = render(<App />);
      await screen.findByRole('button', { name: 'Sign in' });
      fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
      const snapshot = container.querySelector('.page-leaving-wrap > .lp');
      const wrap = container.querySelector('.page-leaving-wrap');
      const canvas = container.querySelector('.public-shell > .lp-fluid');
      const headerInner = container.querySelector('.si-header-inner');
      const brand = container.querySelector('.si-brand');
      // Snapshot must not paint an opaque page background over the
      // fluid canvas and incoming page.
      expect(['transparent', 'rgba(0, 0, 0, 0)']).toContain(
        window.getComputedStyle(must(snapshot)).backgroundColor,
      );
      expect(window.getComputedStyle(must(wrap)).position).toBe('fixed');
      expect(window.getComputedStyle(must(wrap)).zIndex).toBe('60');
      expect(window.getComputedStyle(must(canvas)).position).toBe('fixed');
      expect(window.getComputedStyle(must(canvas)).zIndex).toBe('0');
      expect(window.getComputedStyle(must(headerInner)).width).toContain('1200px');
      expect(window.getComputedStyle(must(headerInner)).height).toBe('68px');
      expect(window.getComputedStyle(must(brand)).fontSize).toBe('18px');
    } finally {
      style.remove();
    }
  });
});

describe('guided demo crossfade', () => {
  it('animates landing to demo to sign-up with one persistent canvas', async () => {
    window.history.replaceState(null, '', '/');
    const { container } = render(<App />);
    await screen.findByRole('button', { name: 'Sign in' });
    const canvas = container.querySelector('.lp-fluid');
    await import('../src/components/DemoMode.tsx');
    fireEvent.click(screen.getAllByRole('button', { name: /Try the demo/ })[0]);
    expect(await screen.findByText('Explore a document.')).toBeTruthy();
    expect(container.querySelector('.gd-page.page-enter')).toBeTruthy();
    expect(container.querySelector('.page-leaving-wrap .lp.page-leaving')).toBeTruthy();
    expect(container.querySelector('.lp-fluid')).toBe(canvas);
    await waitFor(() => expect(container.querySelector('.page-leaving')).toBeNull(), { timeout: 2000 });
    fireEvent.click(screen.getByRole('button', { name: 'Get started' }));
    expect(await screen.findByText('Create your account')).toBeTruthy();
    expect(container.querySelector('.page-leaving-wrap .gd-page.page-leaving')).toBeTruthy();
    expect(container.querySelector('.lp-fluid')).toBe(canvas);
  });
});

describe('forgot password transitions', () => {
  it('crossfades sign-in to forgot-password and back home, one canvas', async () => {
    window.history.replaceState(null, '', '/signin');
    const { container } = render(<App />);
    await screen.findByText('Welcome back');
    const canvas = container.querySelector('.public-shell > .lp-fluid');
    expect(canvas).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }));
    expect(await screen.findByText('Forgot your password?')).toBeTruthy();
    expect(window.location.pathname).toBe('/forgot-password');
    expect(container.querySelector('.si-page-forgot.page-enter')).toBeTruthy();
    expect(container.querySelector('.page-leaving-wrap .si-page.page-leaving')).toBeTruthy();
    expect(container.querySelectorAll('.lp-fluid')).toHaveLength(1);
    expect(container.querySelector('.lp-fluid')).toBe(canvas);
    await waitFor(
      () => expect(container.querySelector('.page-leaving')).toBeNull(),
      { timeout: 2000 },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Welcome back')).toBeTruthy();
    expect(window.location.pathname).toBe('/signin');
    expect(container.querySelector('.lp-fluid')).toBe(canvas);
    await waitFor(
      () => expect(container.querySelector('.page-leaving')).toBeNull(),
      { timeout: 2000 },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }));
    expect(await screen.findByText('Forgot your password?')).toBeTruthy();
    await waitFor(
      () => expect(container.querySelector('.page-leaving')).toBeNull(),
      { timeout: 2000 },
    );
    fireEvent.click(screen.getByRole('button', { name: /Back to home/ }));
    await waitFor(() => expect(window.location.pathname).toBe('/'));
    expect(container.querySelector('.lp.page-enter')).toBeTruthy();
    expect(container.querySelector('.page-leaving-wrap .si-page-forgot.page-leaving')).toBeTruthy();
    expect(container.querySelector('.lp-fluid')).toBe(canvas);
  });
});

describe('reset password transitions', () => {
  it('crossfades reset to forgot-password and sign-in, one canvas', async () => {
    window.history.replaceState(null, '', '/reset-password');
    const { container } = render(<App />);
    expect(await screen.findByText('Reset link not valid')).toBeTruthy();
    expect(container.querySelector('.si-page-reset')).toBeTruthy();
    const canvas = container.querySelector('.public-shell > .lp-fluid');
    expect(canvas).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Request a new link' }));
    expect(await screen.findByText('Forgot your password?')).toBeTruthy();
    expect(window.location.pathname).toBe('/forgot-password');
    expect(container.querySelector('.si-page-forgot.page-enter')).toBeTruthy();
    expect(container.querySelector('.page-leaving-wrap .si-page-reset.page-leaving')).toBeTruthy();
    expect(container.querySelectorAll('.lp-fluid')).toHaveLength(1);
    expect(container.querySelector('.lp-fluid')).toBe(canvas);
    await waitFor(
      () => expect(container.querySelector('.page-leaving')).toBeNull(),
      { timeout: 2000 },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Welcome back')).toBeTruthy();
    expect(container.querySelector('.lp-fluid')).toBe(canvas);
  });
});
