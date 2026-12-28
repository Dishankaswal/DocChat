// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { syntheticPassword } from './helpers/credentials';

type GateFn = ((...args: never[]) => Promise<unknown>) | null;
const gateState = vi.hoisted(() => ({
  register: null as GateFn,
  revoke: null as GateFn,
  revokeOthers: null as GateFn,
  release: null as GateFn,
  heartbeatStatus: null as unknown,
}));
const authState = vi.hoisted(() => ({
  session: null as { access_token: string; user: { id: string; email: string; user_metadata: { full_name: string } } } | null,
  signOut: null as ((...args: never[]) => Promise<unknown>) | null,
}));

vi.mock('../src/supabaseClient.ts', () => ({
  default: {
    auth: {
      getSession: async () => ({ data: { session: authState.session } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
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
    revoke: (...args: never[]) => gateState.revoke?.(...args),
    revokeOthers: (...args: never[]) => gateState.revokeOthers?.(...args),
  }),
  decodeOwnSessionId: () => 'session-1',
  startSessionHeartbeat: ({ onStatus }: { onStatus: (result: unknown) => void }) => {
    if (gateState.heartbeatStatus) {
      const result = gateState.heartbeatStatus;
      gateState.heartbeatStatus = null;
      queueMicrotask(() => onStatus(result));
    }
    return () => {};
  },
}));

vi.mock('../src/components/ChatInterface.tsx', () => ({
  default: () => <div>Workspace open</div>,
}));

import App from '../src/App.tsx';
import SettingsPage from '../src/components/chat/SettingsPage.tsx';
import { matchMediaMock } from './helpers/dom.ts';

const session = {
  access_token: 'token',
  user: { id: 'u1', email: 'dishank@example.com', user_metadata: { full_name: 'Dishank Aswal' } },
};
const active = { status: 'active', sessions: [], maxSessions: 2 };
const blocked = {
  status: 'blocked',
  maxSessions: 2,
  sessions: [
    { handle: 'h1', deviceLabel: 'Chrome on Windows', status: 'active', isCurrent: false, lastSeenAt: '2026-12-25T00:00:00Z' },
    { handle: 'h2', deviceLabel: 'Safari on iPhone', status: 'active', isCurrent: false, lastSeenAt: '2026-12-25T01:00:00Z' },
    { handle: 'h3', deviceLabel: 'Chrome on macOS', status: 'blocked', isCurrent: true, lastSeenAt: '2026-12-25T02:00:00Z' },
  ],
};

beforeEach(() => {
  authState.session = session;
  authState.signOut = vi.fn(async () => ({ error: null }));
  gateState.register = vi.fn(async () => active);
  gateState.revoke = vi.fn(async () => active);
  gateState.revokeOthers = vi.fn(async () => active);
  gateState.release = vi.fn(async () => ({ status: 'released', sessions: [], maxSessions: 2 }));
  gateState.heartbeatStatus = null;
  window.scrollTo = vi.fn();
  window.matchMedia = matchMediaMock(false);
  window.history.replaceState(null, '', '/app');
});
afterEach(() => cleanup());

describe('session gate', () => {
  it('opens the workspace only after register confirms active', async () => {
    render(<App />);
    expect(await screen.findByText('Workspace open')).toBeTruthy();
    expect(gateState.register).toHaveBeenCalledTimes(1);
  });

  it('shows the device-limit screen when blocked and admits after revoke with password', async () => {
    gateState.register = vi.fn(async () => blocked);
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Signed in on 2 devices' })).toBeTruthy();
    expect(screen.getByText('Chrome on Windows')).toBeTruthy();
    expect(screen.getByText('Safari on iPhone')).toBeTruthy();
    expect(screen.queryByText('Workspace open')).toBeNull();

    // Password is required before any revoke call.
    fireEvent.click(screen.getAllByRole('button', { name: 'Sign out' })[0]);
    expect(await screen.findByText(/Re-enter your password/)).toBeTruthy();
    expect(gateState.revoke).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Enter your current password'), {
      target: { value: syntheticPassword('a') },
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Sign out' })[0]);
    expect(await screen.findByText('Workspace open')).toBeTruthy();
    expect(gateState.revoke).toHaveBeenCalledWith('h1', syntheticPassword('a'), '');
  });

  it('fails closed with a retry screen when register throws', async () => {
    gateState.register = vi.fn(async () => {
      const err = Object.assign(new Error('Session service unavailable.'), { code: 'session_registry_unavailable' });
      throw err;
    });
    render(<App />);
    expect(await screen.findByText('Session service unavailable.')).toBeTruthy();
    expect(screen.queryByText('Workspace open')).toBeNull();

    gateState.register = vi.fn(async () => active);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Workspace open')).toBeTruthy();
  });

  it('signs out locally with a plain message when this session was revoked', async () => {
    gateState.register = vi.fn(async () => ({ status: 'revoked', sessions: [], maxSessions: 2 }));
    render(<App />);
    expect(await screen.findByText(/signed out on this device/)).toBeTruthy();
    expect(authState.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(window.location.pathname).toBe('/signin');
    expect(screen.queryByText('Workspace open')).toBeNull();
  });

  it('defers registration on the reset route', async () => {
    window.history.replaceState(null, '', '/reset-password');
    render(<App />);
    await waitFor(() => expect(screen.getByText(/Reset password|New password/)).toBeTruthy());
    expect(gateState.register).not.toHaveBeenCalled();
  });
});

describe('Settings active sessions', () => {
  const settingsProps = (overrides = {}) => ({
    userDisplayName: 'Dishank Aswal',
    username: 'dishankaswal',
    userEmail: 'dishank@example.com',
    onSignOut: vi.fn(),
    onAccountDeleted: vi.fn(),
    deleteAccount: vi.fn(),
    settingsTab: 'account',
    ...overrides,
  });

  it('lists devices with identification, marks this device, and revokes via confirmation dialog', async () => {
    const sessions = [
      { handle: 'h1', deviceLabel: 'Chrome on macOS', status: 'active', isCurrent: true, createdAt: '2026-12-24T02:00:00Z', lastSeenAt: '2026-12-25T02:00:00Z' },
      { handle: 'h2', deviceLabel: 'Safari on iPhone', status: 'active', isCurrent: false, createdAt: '2026-12-24T01:00:00Z', lastSeenAt: '2026-12-25T01:00:00Z' },
    ];
    const client = {
      list: vi.fn(async () => ({ status: 'active', sessions, maxSessions: 2 })),
      revoke: vi.fn(async () => ({ status: 'active', sessions: [sessions[0]], maxSessions: 2 })),
      revokeOthers: vi.fn(async () => active),
    };
    render(<SettingsPage {...settingsProps({ sessionClient: client })} />);
    expect(await screen.findByRole('heading', { name: 'Active sessions' })).toBeTruthy();
    expect(await screen.findByText('Safari on iPhone')).toBeTruthy();
    expect(screen.getByText('This device')).toBeTruthy();
    expect(screen.getByText('2 of 2 devices')).toBeTruthy();
    expect(screen.getByText('Browser: Safari · Operating system: iPhone')).toBeTruthy();
    expect(screen.getAllByText(/Signed in .* · Last active/)).toHaveLength(2);
    expect(screen.getByText(/Current session/)).toBeTruthy();
    // No permanent password field on the page.
    expect(screen.queryByLabelText(/password/i)).toBeNull();
    expect(client.revoke).not.toHaveBeenCalled();

    // Sign out opens a confirmation dialog instead of revoking.
    fireEvent.click(screen.getAllByRole('button', { name: 'Sign out' })[0]);
    const dialog = screen.getByRole('alertdialog');
    expect(within(dialog).getByRole('heading', { name: 'Sign out this device?' })).toBeTruthy();
    const password = within(dialog).getByLabelText(/Re-enter your password/);
    expect(document.activeElement).toBe(password);
    const confirm = within(dialog).getByRole<HTMLButtonElement>('button', { name: 'Sign out' });
    expect(confirm.disabled).toBe(true);
    fireEvent.change(password, { target: { value: syntheticPassword('a') } });
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    await waitFor(() => expect(client.revoke).toHaveBeenCalledWith('h2', syntheticPassword('a'), ''));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    // List refreshes after revoke.
    await waitFor(() => expect(client.list.mock.calls.length).toBeGreaterThan(1));
  });

  it('revoke-all dialog gates on captcha, errors below password, traps focus, escape returns focus', async () => {
    const sessions = [
      { handle: 'h1', deviceLabel: 'Chrome on macOS', status: 'active', isCurrent: true, lastSeenAt: '2026-12-25T02:00:00Z' },
      { handle: 'h2', deviceLabel: 'Safari on iPhone', status: 'active', isCurrent: false, lastSeenAt: '2026-12-25T01:00:00Z' },
    ];
    const client = {
      list: vi.fn(async () => ({ status: 'active', sessions, maxSessions: 2 })),
      revoke: vi.fn(),
      revokeOthers: vi.fn(async () => { throw new Error('Password confirmation failed.'); }),
    };
    window.turnstile = {
      render: (_el, opts) => { opts.callback?.('tok-123'); return 'widget-1'; },
      remove: vi.fn(),
    };
    try {
      render(<SettingsPage {...settingsProps({ sessionClient: client, captchaSiteKey: 'test-site-key' })} />);
      const trigger = await screen.findByRole('button', { name: 'Sign out all other devices' });
      fireEvent.click(trigger);
      const dialog = screen.getByRole('alertdialog');
      expect(within(dialog).getByRole('heading', { name: 'Sign out all other devices?' })).toBeTruthy();
      const password = within(dialog).getByLabelText(/Re-enter your password/);
      const confirm = within(dialog).getByRole<HTMLButtonElement>('button', { name: 'Sign out all other devices' });
      expect(confirm.disabled).toBe(true);
      fireEvent.change(password, { target: { value: syntheticPassword('b') } });
      await waitFor(() => expect(confirm.disabled).toBe(false));

      // Tab from the last control wraps to the first (close button).
      confirm.focus();
      fireEvent.keyDown(confirm, { key: 'Tab' });
      expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Close dialog' }));

      fireEvent.click(confirm);
      await waitFor(() => expect(client.revokeOthers).toHaveBeenCalledWith(syntheticPassword('b'), 'tok-123'));
      const alert = await within(dialog).findByRole('alert');
      expect(alert.textContent).toContain('Password confirmation failed.');
      // Error sits directly below the password field.
      expect(password.nextElementSibling).toBe(alert);
      expect(screen.getByRole('alertdialog')).toBeTruthy();

      fireEvent.keyDown(dialog, { key: 'Escape' });
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(document.activeElement).toBe(trigger);
    } finally {
      delete window.turnstile;
    }
  });

  it('signs out locally when list reports this session is not active', async () => {
    const onSignOut = vi.fn();
    const client = {
      list: vi.fn(async () => ({ status: 'revoked', sessions: [], maxSessions: 2 })),
      revoke: vi.fn(),
      revokeOthers: vi.fn(),
    };
    render(<SettingsPage {...settingsProps({ sessionClient: client, onSignOut })} />);
    await waitFor(() => expect(onSignOut).toHaveBeenCalled());
  });
});
