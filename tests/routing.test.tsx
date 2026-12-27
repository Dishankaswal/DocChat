// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const authState = vi.hoisted(() => ({ session: null as { user: { id: string; email: string; user_metadata: { full_name: string } } } | null }));

vi.mock('../src/supabaseClient.ts', () => ({
  default: {
    auth: {
      getSession: async () => ({ data: { session: authState.session } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
      signOut: vi.fn(async () => {}),
    },
  },
}));

// Session gate: register resolves active so the workspace opens.
vi.mock('../src/utils/sessionLimit.ts', () => ({
  getCachedSessions: () => null,
  prefetchSessions: (client: { list: () => unknown }) => client.list(),
  invalidateSessionsCache: () => {},
  createSessionLimit: () => ({
    register: async () => ({ status: 'active', sessions: [], maxSessions: 2 }),
    heartbeat: async () => ({ status: 'active', sessions: [], maxSessions: 2 }),
    list: async () => ({ status: 'active', sessions: [], maxSessions: 2 }),
    release: async () => ({ status: 'released', sessions: [], maxSessions: 2 }),
    revoke: async () => ({ status: 'active', sessions: [], maxSessions: 2 }),
    revokeOthers: async () => ({ status: 'active', sessions: [], maxSessions: 2 }),
  }),
  decodeOwnSessionId: () => 'test-session',
  startSessionHeartbeat: () => () => {},
}));
vi.mock('../src/data/docchatRepository.ts', () => ({
  docChatRepository: {
    fetchFiles: async () => [],
    fetchChats: async () => [{ id: 'c1', title: 'Lease questions' }],
    loadChat: async () => ({
      messages: [{ role: 'user', content: 'When does it end?' }],
      selectedFiles: [],
    }),
    saveChat: async () => 'c1',
  },
  blankCitationsForDocument: <T,>(messages: T) => messages,
  fileTokenEstimate: () => 0,
}));

import App from '../src/App.tsx';

const session = { user: { id: 'u1', email: 'dishank@example.com', user_metadata: { full_name: 'Dishank Aswal' } } };

beforeEach(() => {
  authState.session = null;
  window.scrollTo = vi.fn();
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(() => cleanup());

describe('app routing', () => {
  it('landing to sign in pushes history; back and forward work', async () => {
    window.history.replaceState(null, '', '/');
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(window.location.pathname).toBe('/signin');
    expect(await screen.findByText('Welcome back')).toBeTruthy();

    window.history.back();
    await waitFor(() => expect(window.location.pathname).toBe('/'));
    expect((await screen.findAllByText(/Your documents./)).length).toBeGreaterThan(0);

    window.history.forward();
    await waitFor(() => expect(window.location.pathname).toBe('/signin'));
    expect(await screen.findByText('Welcome back')).toBeTruthy();
  });

  it('direct access to auth and demo paths renders those pages', async () => {
    window.history.replaceState(null, '', '/signup');
    const { unmount } = render(<App />);
    expect((await screen.findAllByText('Create your account')).length).toBeGreaterThan(0);
    unmount();
    window.history.replaceState(null, '', '/demo');
    render(<App />);
    expect((await screen.findAllByText(/guided demo|Sample Lease/i)).length).toBeGreaterThan(0);
  });

  it('protected direct access redirects to sign in preserving destination', async () => {
    window.history.replaceState(null, '', '/app/documents');
    render(<App />);
    await waitFor(() => expect(window.location.pathname).toBe('/signin'));
    expect(new URLSearchParams(window.location.search).get('next')).toBe('/app/documents');
    expect(await screen.findByText('Welcome back')).toBeTruthy();
  });

  it('signed-in direct access to settings and a chat id renders them', async () => {
    authState.session = session;
    window.history.replaceState(null, '', '/app/settings');
    const { unmount } = render(<App />);
    expect((await screen.findAllByText(/Settings/)).length).toBeGreaterThan(0);
    unmount();
    window.history.replaceState(null, '', '/app/chat/c1');
    render(<App />);
    expect(await screen.findByText('When does it end?')).toBeTruthy();
    expect(window.location.pathname).toBe('/app/chat/c1');
  });

  it('signed-in navigation between app pages pushes history entries', async () => {
    authState.session = session;
    window.history.replaceState(null, '', '/app');
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'My documents' }));
    expect(window.location.pathname).toBe('/app/documents');
    window.history.back();
    await waitFor(() => expect(window.location.pathname).toBe('/app'));
    window.history.forward();
    await waitFor(() => expect(window.location.pathname).toBe('/app/documents'));
  });
});
