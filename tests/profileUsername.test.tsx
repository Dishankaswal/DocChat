// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import SettingsPage from '../src/components/chat/SettingsPage.tsx';
import Sidebar from '../src/components/chat/Sidebar.tsx';
import { createAuthRepository } from '../src/data/authRepository.ts';
import { userDisplayName } from '../src/utils/userDisplayName.ts';
import { validateUsername } from '../src/utils/username.ts';
import { fakeSupabaseClient } from './helpers/fakeClient.ts';
import { matchMediaMock, must } from './helpers/dom.ts';

vi.mock('../src/supabaseClient.ts', () => ({
  default: { auth: {}, from: vi.fn(), rpc: vi.fn() },
}));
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

beforeEach(() => {
  localStorage.clear();
  window.matchMedia = matchMediaMock(false);
});
afterEach(() => cleanup());

describe('username validation and persistence', () => {
  it('normalises and accepts profile names', () => {
    expect(validateUsername('  Dishank   Aswal ')).toEqual({ username: 'Dishank Aswal', error: '' });
    expect(validateUsername('dishank_aswal-02').error).toBe('');
  });

  it('rejects short, long and markup-bearing usernames', () => {
    expect(validateUsername('D').error).toContain('at least 2');
    expect(validateUsername('a'.repeat(41)).error).toContain('40 characters or fewer');
    expect(validateUsername('<script>').error).toContain('letters, numbers');
    expect(validateUsername('-Dishank').error).toContain('starting and ending');
  });

  it('validates again in the repository before updating metadata', async () => {
    const updateUser = vi.fn().mockResolvedValue({ data: { user: {} }, error: null });
    const repo = createAuthRepository(fakeSupabaseClient({ auth: { updateUser } }), 'https://example.test');
    await expect(repo.updateUsername('  Dishank   Aswal ')).resolves.toBe('Dishank Aswal');
    expect(updateUser).toHaveBeenCalledWith({ data: { username: 'Dishank Aswal' } });
    await expect(repo.updateUsername('<bad>')).rejects.toThrow('letters, numbers');
    expect(updateUser).toHaveBeenCalledTimes(1);
  });

  it('saved username wins for every display surface', () => {
    expect(userDisplayName({
      email: 'dishuaswal2002@example.com',
      user_metadata: { full_name: 'Old Name', username: 'Dishank Aswal' },
    })).toBe('Dishank Aswal');
  });
});

describe('Settings username editing', () => {
  const props = (overrides = {}) => ({
    userDisplayName: 'Dishuaswal',
    username: 'Dishuaswal',
    userEmail: 'dishank@example.com',
    onSignOut: vi.fn(),
    onAccountDeleted: vi.fn(),
    deleteAccount: vi.fn(),
    settingsTab: 'account',
    ...overrides,
  });

  it('saves a valid username and reports it for synchronisation', async () => {
    const updateUsername = vi.fn().mockResolvedValue('Dishank Aswal');
    const onUsernameChange = vi.fn();
    render(<SettingsPage {...props({ updateUsername, onUsernameChange })} />);
    const input = screen.getByLabelText('Username');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save username' }).disabled).toBe(true);
    fireEvent.change(input, { target: { value: 'Dishank Aswal' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save username' }));
    await waitFor(() => expect(screen.getByText('Username updated.')).toBeTruthy());
    expect(updateUsername).toHaveBeenCalledWith('Dishank Aswal');
    expect(onUsernameChange).toHaveBeenCalledWith('Dishank Aswal');
  });

  it('shows inline validation and does not call persistence for invalid input', async () => {
    const updateUsername = vi.fn();
    render(<SettingsPage {...props({ updateUsername })} />);
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: '<bad>' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save username' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('letters, numbers'));
    expect(updateUsername).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Username').getAttribute('aria-invalid')).toBe('true');
  });

  it('surfaces persistence failures without claiming success', async () => {
    const updateUsername = vi.fn().mockRejectedValue(new Error('Network unavailable'));
    const onUsernameChange = vi.fn();
    render(<SettingsPage {...props({ updateUsername, onUsernameChange })} />);
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'Dishank Aswal' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save username' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Network unavailable'));
    expect(onUsernameChange).not.toHaveBeenCalled();
  });

  it('sidebar and popover render the synchronised name and initials', () => {
    render(<Sidebar
      open chats={[]} currentChatId={null} selectedTokens={0}
      userDisplayName="Dishank Aswal" view="settings"
      onNavigate={vi.fn()} onNewChat={vi.fn()} onLoadChat={vi.fn()}
      onRenameChat={vi.fn()} onDeleteChat={vi.fn()}
      onCollapse={vi.fn()}
    />);
    expect(must(document.querySelector('.user-name-sidebar')).textContent).toBe('Dishank Aswal');
    expect(must(document.querySelector('.sidebar-avatar')).textContent).toBe('DA');
    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }));
    expect(must(document.querySelector('.account-popover-name')).textContent).toBe('Dishank Aswal');
  });
});

describe('sidebar profile geometry', () => {
  it('moves the row down 7px and centres balanced hover padding', () => {
    const css = readFileSync('src/styles/sidebar.css', 'utf8');
    expect(css).toContain('margin-top: 7px;\n  margin-bottom: -7px;');
    expect(css).toContain('width: calc(100% - 1px);');
    expect(css).toContain('padding: 6px 8px;');
  });
});
