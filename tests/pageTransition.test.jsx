// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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
afterEach(() => cleanup());

describe('landing and sign-in page transition', () => {
  it('animates landing to sign-in and back home, including history', async () => {
    window.history.replaceState(null, '', '/');
    const { container } = render(<App />);
    await screen.findByRole('button', { name: 'Sign in' });
    // No animation on first load.
    expect(container.querySelector('.page-enter')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Welcome back')).toBeTruthy();
    expect(container.querySelector('.si-page.page-enter')).toBeTruthy();
    // Exactly one fluid canvas, never duplicated by the transition.
    expect(container.querySelectorAll('.lp-fluid')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: /Back to home/ }));
    await waitFor(() => expect(window.location.pathname).toBe('/'));
    expect(container.querySelector('.lp.page-enter')).toBeTruthy();
    expect(container.querySelectorAll('.lp-fluid')).toHaveLength(1);

    window.history.back();
    await waitFor(() => expect(window.location.pathname).toBe('/signin'));
    expect(container.querySelector('.si-page.page-enter')).toBeTruthy();
  });

  it('does not animate Get started to sign-up', async () => {
    window.history.replaceState(null, '', '/');
    const { container } = render(<App />);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Get started' }))[0]);
    await waitFor(() => expect(window.location.pathname).toBe('/signup'));
    expect(container.querySelector('.page-enter')).toBeNull();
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

  it('transition CSS excludes the fluid canvas and honours reduced motion', () => {
    const css = readFileSync('src/styles/design-system.css', 'utf8');
    expect(css).toMatch(/\.page-enter > :not\(\.lp-fluid\) \{\s*animation: page-enter 260ms/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.page-enter > :not\(\.lp-fluid\) \{ animation: none; \}/);
  });
});
