// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import SettingsPage from '../src/components/chat/SettingsPage.tsx';
import Sidebar from '../src/components/chat/Sidebar.tsx';
import { setThemePreference } from '../src/utils/theme.ts';
import { must } from './helpers/dom.ts';

vi.mock('../src/supabaseClient.ts', () => ({
  default: { auth: {}, from: vi.fn(), rpc: vi.fn() },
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

function settingsProps(overrides = {}) {
  return {
    userDisplayName: 'Dishank Aswal',
    username: 'dishankaswal',
    userEmail: 'dishank@example.com',
    onSignOut: vi.fn(),
    onAccountDeleted: vi.fn(),
    deleteAccount: vi.fn(),
    ...overrides,
  };
}

function sidebarProps(overrides = {}) {
  return {
    open: true,
    chats: [{ id: 'c1', title: 'Lease questions', updated_at: new Date().toISOString() }],
    currentChatId: 'c1',
    selectedTokens: 120,
    userDisplayName: 'Dishank Aswal',
    view: 'settings' as const,
    onNavigate: vi.fn(),
    onNewChat: vi.fn(),
    onLoadChat: vi.fn(),
    onRenameChat: vi.fn(),
    onDeleteChat: vi.fn(),
    onCollapse: vi.fn(),
    onExpand: vi.fn(),
    ...overrides,
  };
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.dataset.theme = 'light';
  document.documentElement.dataset.themePreference = 'light';
  window.matchMedia = vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});
afterEach(() => cleanup());

describe('Phase 4 settings structure and tabs', () => {
  it('defaults to General with heading, tabs and no ACCOUNT eyebrow', () => {
    render(<SettingsPage {...settingsProps()} />);
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeTruthy();
    expect(screen.getByText('Manage your preferences and account settings.')).toBeTruthy();
    expect(screen.queryByText('ACCOUNT')).toBeNull();
    expect(screen.getByRole('tab', { name: /General/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: /Account/ })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /Data & privacy/ })).toBeTruthy();
    expect(screen.getByText('Appearance')).toBeTruthy();
    expect(screen.getByText('English')).toBeTruthy();
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('supports keyboard tab navigation', () => {
    render(<SettingsPage {...settingsProps()} />);
    const general = screen.getByRole('tab', { name: /General/ });
    general.focus();
    fireEvent.keyDown(general, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: /Account/ }).getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: /Account/ }));
    fireEvent.keyDown(must(document.activeElement), { key: 'End' });
    expect(screen.getByRole('tab', { name: /Data & privacy/ }).getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(must(document.activeElement), { key: 'Home' });
    expect(screen.getByRole('tab', { name: /General/ }).getAttribute('aria-selected')).toBe('true');
  });
});

describe('appearance selection', () => {
  it('selects Light, Dark and System as radios, applies and persists', () => {
    render(<SettingsPage {...settingsProps()} />);
    const dark = screen.getByRole('radio', { name: 'Dark appearance' });
    fireEvent.click(dark);
    expect(dark.getAttribute('aria-checked')).toBe('true');
    expect(localStorage.getItem('docchat-theme')).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.dataset.themePreference).toBe('dark');

    const light = screen.getByRole('radio', { name: 'Light appearance' });
    fireEvent.click(light);
    expect(localStorage.getItem('docchat-theme')).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');

    const system = screen.getByRole('radio', { name: 'System appearance' });
    fireEvent.click(system);
    expect(system.getAttribute('aria-checked')).toBe('true');
    expect(localStorage.getItem('docchat-theme')).toBe('system');
    expect(document.documentElement.dataset.themePreference).toBe('system');
    // matchMedia mock reports a light OS in this suite.
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    // Exactly one checked.
    expect(screen.getAllByRole('radio').filter((r) => r.getAttribute('aria-checked') === 'true')).toHaveLength(1);
  });

  it('supports arrow-key radio selection', () => {
    render(<SettingsPage {...settingsProps()} />);
    const dark = screen.getByRole('radio', { name: 'Dark appearance' });
    dark.focus();
    fireEvent.keyDown(dark, { key: 'ArrowRight' });
    expect(screen.getByRole('radio', { name: 'System appearance' }).getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'System appearance' }));
    fireEvent.keyDown(must(document.activeElement), { key: 'ArrowRight' });
    expect(screen.getByRole('radio', { name: 'Light appearance' }).getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Light appearance' }));
  });

  it('syncs with sidebar theme changes through the shared preference', () => {
    render(
      <>
        <Sidebar {...sidebarProps()} />
        <SettingsPage {...settingsProps()} />
      </>
    );
    // Sidebar toggle from light resolved switches to explicit dark.
    fireEvent.click(screen.getByRole('button', { name: 'Switch to dark mode' }));
    expect(screen.getByRole('radio', { name: 'Dark appearance' }).getAttribute('aria-checked')).toBe('true');
    // Settings selection updates the sidebar toggle label.
    fireEvent.click(screen.getByRole('radio', { name: 'Light appearance' }));
    expect(screen.getByRole('button', { name: 'Switch to dark mode' })).toBeTruthy();
    // External preference change (account menu path) syncs the cards.
    act(() => { setThemePreference('dark'); });
    expect(screen.getByRole('radio', { name: 'Dark appearance' }).getAttribute('aria-checked')).toBe('true');
  });
});

describe('account tab and sign out', () => {
  it('shows actual identity, username and email without fake controls', () => {
    render(<SettingsPage {...settingsProps()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Account/ }));
    expect(screen.getByText('Your account')).toBeTruthy();
    expect(screen.getByText('Dishank Aswal')).toBeTruthy();
    expect(screen.getByText('Personal account')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Username').value).toBe('dishankaswal');
    expect(screen.getByText('dishank@example.com')).toBeTruthy();
    expect(must(document.querySelector('.settings-avatar')).textContent).toBe('DA');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save username' }).disabled).toBe(true);
  });

  it('signs out once with loading state and surfaces errors', async () => {
    let resolveSignOut: ((value?: unknown) => void) | undefined;
    const onSignOut = vi.fn(() => new Promise((resolve) => { resolveSignOut = resolve; }));
    render(<SettingsPage {...settingsProps({ onSignOut })} />);
    fireEvent.click(screen.getByRole('tab', { name: /Account/ }));
    const button = screen.getByRole('button', { name: 'Sign out' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(onSignOut).toHaveBeenCalledTimes(1);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /Signing out/ }).disabled).toBe(true);
    await act(async () => { resolveSignOut?.(); });

    const failing = vi.fn().mockRejectedValue(new Error('Network unavailable'));
    cleanup();
    render(<SettingsPage {...settingsProps({ onSignOut: failing })} />);
    fireEvent.click(screen.getByRole('tab', { name: /Account/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Network unavailable'));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Sign out' }).disabled).toBe(false);
  });
});

describe('data and privacy deletion', () => {
  function openDialog(props = {}) {
    const utils = render(<SettingsPage {...settingsProps(props)} />);
    fireEvent.click(screen.getByRole('tab', { name: /Data & privacy/ }));
    const trigger = screen.getByRole<HTMLButtonElement>('button', { name: 'Delete account' });
    fireEvent.click(trigger);
    return { ...utils, trigger };
  }

  it('opens dialog without deleting, gates on DELETE and password, cancel restores focus', () => {
    const deleteAccount = vi.fn();
    const { trigger } = openDialog({ deleteAccount });
    // Export and delete actions stay on one line.
    expect(trigger.className).toContain('settings-btn-nowrap');
    expect(screen.getByRole('button', { name: 'Export data' }).className).toContain('settings-btn-nowrap');
    expect(deleteAccount).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Delete your account?' })).toBeTruthy();
    const confirm = within(screen.getByRole('alertdialog')).getByRole<HTMLButtonElement>('button', { name: 'Delete account' });
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Type DELETE to confirm.'), { target: { value: 'delete' } });
    fireEvent.change(screen.getByLabelText('Re-enter your password.'), { target: { value: 'secret' } });
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Type DELETE to confirm.'), { target: { value: 'DELETE' } });
    expect(confirm.disabled).toBe(false);
    expect(deleteAccount).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    // Reopening resets the confirmation input.
    fireEvent.click(trigger);
    expect(screen.getByLabelText<HTMLInputElement>('Type DELETE to confirm.').value).toBe('');
    fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(deleteAccount).not.toHaveBeenCalled();
  });

  it('deletes once via the service with password and reports success only after', async () => {
    let resolveDelete: ((value: { deleted: boolean }) => void) | undefined;
    const deleteAccount = vi.fn(() => new Promise((resolve) => { resolveDelete = resolve; }));
    const onAccountDeleted = vi.fn();
    openDialog({ deleteAccount, onAccountDeleted });
    fireEvent.change(screen.getByLabelText('Type DELETE to confirm.'), { target: { value: 'DELETE' } });
    fireEvent.change(screen.getByLabelText('Re-enter your password.'), { target: { value: 'secret' } });
    const confirm = within(screen.getByRole('alertdialog')).getByRole<HTMLButtonElement>('button', { name: 'Delete account' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(deleteAccount).toHaveBeenCalledTimes(1);
    expect(deleteAccount).toHaveBeenCalledWith('secret', '');
    expect(onAccountDeleted).not.toHaveBeenCalled();
    await act(async () => { resolveDelete?.({ deleted: true }); });
    expect(onAccountDeleted).toHaveBeenCalledTimes(1);
  });

  it('shows deletion failure and keeps the dialog open', async () => {
    const deleteAccount = vi.fn().mockRejectedValue(new Error('Password confirmation failed.'));
    const onAccountDeleted = vi.fn();
    openDialog({ deleteAccount, onAccountDeleted });
    fireEvent.change(screen.getByLabelText('Type DELETE to confirm.'), { target: { value: 'DELETE' } });
    fireEvent.change(screen.getByLabelText('Re-enter your password.'), { target: { value: 'wrong' } });
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole<HTMLButtonElement>('button', { name: 'Delete account' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Password confirmation failed.'));
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect(onAccountDeleted).not.toHaveBeenCalled();
  });
});

describe('persistent sidebar on settings route', () => {
  it('keeps history visible, settings active, previous chat not active, click opens chat', () => {
    const onLoadChat = vi.fn();
    render(<Sidebar {...sidebarProps({ onLoadChat })} />);
    expect(screen.getByText('Lease questions')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Settings' }).className).toContain('active');
    const chatButton = screen.getByRole('button', { name: 'Lease questions' });
    expect(chatButton.getAttribute('aria-current')).toBeNull();
    expect(must(chatButton.closest('.sidebar-chat-item')).className).not.toContain('active');
    fireEvent.click(chatButton);
    expect(onLoadChat).toHaveBeenCalledWith('c1');
  });
});

describe('settings palette and layout tokens', () => {
  it('defines exact palette values and settings dimensions', () => {
    const tokens = readFileSync('src/styles/design-system.css', 'utf8');
    const css = readFileSync('src/styles/settings.css', 'utf8');
    for (const value of [
      '--card-surface: #FFFFFF;', '--card-surface: #151515;',
      '--dialog-surface: #FFFFFF;', '--dialog-surface: #151515;',
      '--secondary-surface: #F0F0F2;', '--secondary-surface: #202020;',
      '--accent-text: #2563EB;', '--accent-text: #93C5FD;',
      '--destructive-border: #FECACA;', '--destructive-border: #563333;',
      '--destructive-solid: #B91C1C;', '--destructive-solid-hover: #991B1B;',
    ]) expect(tokens).toContain(value);
    expect(css).toContain('max-width: 960px');
    expect(css).toContain('font-size: 29px');
    expect(css).toContain('border-bottom: 2px solid transparent');
    expect(css).toContain('aspect-ratio: 1.5 / 1');
    expect(css).toContain('width: min(440px, 100%)');
    expect(css).toContain('prefers-reduced-motion');
    expect(css).not.toContain('linear-gradient');
  });
});
