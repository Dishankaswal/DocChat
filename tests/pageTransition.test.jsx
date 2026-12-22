// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/supabaseClient.js', () => ({
  default: {
    auth: {
      getSession: async () => ({ data: { session: null } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
      signOut: vi.fn(async () => {}),
    },
  },
}));

import App from '../src/App.jsx';

beforeEach(() => {
  window.scrollTo = vi.fn();
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('landing and sign-in crossfade', () => {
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
    const leaving = container.querySelector('.page-leaving-wrap .lp.page-leaving');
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

  it('does not animate Get started to sign-up', async () => {
    window.history.replaceState(null, '', '/');
    const { container } = render(<App />);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Get started' }))[0]);
    await waitFor(() => expect(window.location.pathname).toBe('/signup'));
    expect(container.querySelector('.page-enter')).toBeNull();
    expect(container.querySelector('.page-leaving')).toBeNull();
  });

  it('reduced motion navigates instantly with no snapshot', async () => {
    const original = window.matchMedia;
    window.matchMedia = (query) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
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

  it('crossfade CSS: constant theme background, 360ms overlap, no white flash', () => {
    const css = readFileSync('src/styles/design-system.css', 'utf8');
    expect(css).toContain('html:has(.public-shell)');
    expect(css).toContain('background: var(--landing-background)');
    expect(css).toContain('scrollbar-gutter: stable');
    expect(css).toMatch(/\.page-enter \{\s*animation: page-crossfade-in 360ms/);
    expect(css).toMatch(/\.page-leaving \{[^}]*animation: page-crossfade-out 360ms/);
    expect(css).toMatch(/\.public-shell > \.lp,\s*\.public-shell > \.si-page \{\s*background: transparent;/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.page-enter, \.page-leaving \{ animation: none; \}/);
    // Sign-in header aligns with the landing nav so the logo holds still.
    const signinCss = readFileSync('src/styles/signin.css', 'utf8');
    expect(signinCss).toContain('height: 68px');
    expect(signinCss).toContain('padding: 0 max(32px, calc((100% - 1200px) / 2))');
  });
});
