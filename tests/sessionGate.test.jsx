// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const gateState = vi.hoisted(() => ({
  register: null,
  revoke: null,
  revokeOthers: null,
  release: null,
  heartbeatStatus: null,
}));
const authState = vi.hoisted(() => ({ session: null, signOut: null }));

vi.mock('../src/supabaseClient.js', () => ({
  default: {
    auth: {
      getSession: async () => ({ data: { session: authState.session } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
      signOut: (...args) => authState.signOut(...args),
    },
  },
}));

vi.mock('../src/utils/sessionLimit.js', () => ({
  createSessionLimit: () => ({
    register: (...args) => gateState.register(...args),
    heartbeat: async () => ({ status: 'active', sessions: [], maxSessions: 2 }),
    list: async () => ({ status: 'active', sessions: [], maxSessions: 2 }),
    release: (...args) => gateState.release(...args),
    revoke: (...args) => gateState.revoke(...args),
    revokeOthers: (...args) => gateState.revokeOthers(...args),
  }),
  decodeOwnSessionId: () => 'session-1',
  startSessionHeartbeat: ({ onStatus }) => {
    if (gateState.heartbeatStatus) {
      const result = gateState.heartbeatStatus;
      gateState.heartbeatStatus = null;
      queueMicrotask(() => onStatus(result));
    }
    return () => {};
  },
}));

vi.mock('../src/components/ChatInterface.jsx', () => ({
  default: () => <div>Workspace open</div>,
}));

import App from '../src/App.jsx';
import SettingsPage from '../src/components/chat/SettingsPage.jsx';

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
  window.matchMedia = vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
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

    fireEvent.change(screen.getByLabelText('Confirm your password'), {
      target: { value: 'secret-password' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Sign out' })[0]);
    expect(await screen.findByText('Workspace open')).toBeTruthy();
    expect(gateState.revoke).toHaveBeenCalledWith('h1', 'secret-password');
  });

  it('fails closed with a retry screen when register throws', async () => {
    gateState.register = vi.fn(async () => {
      const err = new Error('Session service unavailable.');
      err.code = 'session_registry_unavailable';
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

  it('lists devices, marks this device, and revokes another with password', async () => {
    const sessions = [
      { handle: 'h1', deviceLabel: 'Chrome on macOS', status: 'active', isCurrent: true, lastSeenAt: '2026-12-25T02:00:00Z' },
      { handle: 'h2', deviceLabel: 'Safari on iPhone', status: 'active', isCurrent: false, lastSeenAt: '2026-12-25T01:00:00Z' },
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

    fireEvent.change(screen.getByLabelText(/Confirm your password/), {
      target: { value: 'secret-password' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Sign out' })[0]);
    await waitFor(() => expect(client.revoke).toHaveBeenCalledWith('h2', 'secret-password'));
    // List refreshes after revoke.
    await waitFor(() => expect(client.list.mock.calls.length).toBeGreaterThan(1));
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
