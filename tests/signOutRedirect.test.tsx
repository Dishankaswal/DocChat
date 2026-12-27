// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type GateFn = ((...args: never[]) => Promise<unknown>) | null;
const authState = vi.hoisted(() => ({
  session: null as { access_token: string; user: { id: string; email: string; user_metadata: { full_name: string } } } | null,
  signOut: null as GateFn,
  callback: null as ((event: string, session: unknown) => void) | null,
}));
const gateState = vi.hoisted(() => ({ register: null as GateFn, release: null as GateFn }));

vi.mock('../src/supabaseClient.ts', () => ({
  default: {
    auth: {
      getSession: async () => ({ data: { session: authState.session } }),
      onAuthStateChange: (callback: (event: string, session: unknown) => void) => {
        authState.callback = callback;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
      signOut: (...args: never[]) => authState.signOut?.(...args),
    },
  },
}));

vi.mock('../src/utils/sessionLimit.ts', () => ({
  getCachedSessions: () => null,
  prefetchSessions: (client: { list: () => unknown }) => client.list(),
  invalidateSessionsCache: () => {},
  createSessionLimit: () => ({
    register: (...args: never[]) => gateState.register?.(...args),
    heartbeat: async () => ({ status: 'active', sessions: [], maxSessions: 2 }),
    list: async () => ({ status: 'active', sessions: [], maxSessions: 2 }),
    release: (...args: never[]) => gateState.release?.(...args),
    revoke: async () => ({ status: 'active', sessions: [], maxSessions: 2 }),
    revokeOthers: async () => ({ status: 'active', sessions: [], maxSessions: 2 }),
  }),
  decodeOwnSessionId: () => 'session-1',
  startSessionHeartbeat: () => () => {},
}));

// Both real entry points (sidebar account popover and Settings
// account section) funnel through the same onLogout prop.
vi.mock('../src/components/ChatInterface.tsx', () => ({
  default: ({ onLogout }: { onLogout: () => Promise<void> }) => (
    <div>
      Workspace open
      <button type="button" onClick={() => onLogout().catch(() => {})}>Sidebar sign out</button>
      <button type="button" onClick={() => onLogout().catch(() => {})}>Settings sign out</button>
    </div>
  ),
}));

import App from '../src/App.tsx';

const session = {
  access_token: 'token',
  user: { id: 'u1', email: 'dishank@example.com', user_metadata: { full_name: 'Dishank Aswal' } },
};
const active = { status: 'active', sessions: [], maxSessions: 2 };

beforeEach(() => {
  authState.session = session;
  authState.callback = null;
  authState.signOut = vi.fn(async () => ({ error: null }));
  gateState.register = vi.fn(async () => active);
  gateState.release = vi.fn(async () => ({ status: 'released', sessions: [], maxSessions: 2 }));
  window.scrollTo = vi.fn();
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
  window.matchMedia = vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  window.history.replaceState(null, '', '/app');
});
afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute('data-theme');
  window.localStorage.clear();
});

describe.each([
  ['Sidebar sign out', 'light'],
  ['Settings sign out', 'dark'],
])('intentional sign-out via %s in %s theme', (buttonName, theme) => {
  it('goes straight to landing and never mounts sign-in', async () => {
    document.documentElement.dataset.theme = theme;
    let finishSignOut: (() => void) | undefined;
    authState.signOut = vi.fn(() => {
      // supabase-js emits SIGNED_OUT before signOut resolves; that
      // emission racing the route guard was the flash.
      authState.callback?.('SIGNED_OUT', null);
      return new Promise((resolve) => { finishSignOut = () => resolve({ error: null }); });
    });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: buttonName }));

    // Mid-sign-out: landing is already showing, sign-in never mounted.
    expect((await screen.findAllByText(/Your documents\./)).length).toBeGreaterThan(0);
    expect(screen.queryByText('Welcome back')).toBeNull();
    expect(screen.queryByText('Workspace open')).toBeNull();
    expect(window.location.pathname).toBe('/');
    expect(document.documentElement.dataset.theme).toBe(theme);

    await act(async () => { finishSignOut?.(); });
    await waitFor(() => expect(screen.queryByText('Welcome back')).toBeNull());
    expect(window.location.pathname).toBe('/');
    expect(authState.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(gateState.release).toHaveBeenCalledTimes(1);
  });
});

describe('sign-out guards', () => {
  it('browser Back after sign-out does not restore authenticated content', async () => {
    window.history.pushState(null, '', '/app/documents');
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Sidebar sign out' }));
    expect((await screen.findAllByText(/Your documents\./)).length).toBeGreaterThan(0);
    expect(window.location.pathname).toBe('/');

    window.history.back();
    await waitFor(() => expect(window.location.pathname).toBe('/signin'));
    expect(screen.queryByText('Workspace open')).toBeNull();
    expect(await screen.findByText('Welcome back')).toBeTruthy();
  });

  it('involuntary session loss still redirects to sign-in with a notice', async () => {
    gateState.register = vi.fn(async () => ({ status: 'revoked', sessions: [], maxSessions: 2 }));
    authState.signOut = vi.fn(async () => {
      authState.callback?.('SIGNED_OUT', null);
      return { error: null };
    });
    render(<App />);
    expect(await screen.findByText(/signed out on this device/)).toBeTruthy();
    expect(window.location.pathname).toBe('/signin');
    expect(screen.queryByText('Workspace open')).toBeNull();
  });
});
