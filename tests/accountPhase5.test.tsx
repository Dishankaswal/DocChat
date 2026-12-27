// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Sidebar from '../src/components/chat/Sidebar.tsx';
import SettingsPage from '../src/components/chat/SettingsPage.tsx';
import { documentContextSummary } from '../src/utils/documentContext.ts';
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

function sidebarProps(overrides = {}) {
  return {
    open: true,
    chats: [{ id: 'c1', title: 'Lease questions', updated_at: new Date().toISOString() }],
    currentChatId: 'c1',
    selectedTokens: 12500,
    selectedCount: 2,
    userDisplayName: 'Dishank Aswal',
    view: 'home' as const,
    onNavigate: vi.fn(),
    onNewChat: vi.fn(),
    onLoadChat: vi.fn(),
    onRenameChat: vi.fn(),
    onDeleteChat: vi.fn(),
    onCollapse: vi.fn(),
    onExpand: vi.fn(),
    onOpenSettingsTab: vi.fn(),
    onSignOut: vi.fn(),
    ...overrides,
  };
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.dataset.theme = 'light';
  window.matchMedia = vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  window.innerWidth = 1280;
  window.innerHeight = 800;
});
afterEach(() => cleanup());

describe('Phase 5 account popover', () => {
  it('shows identity and document context, removes duplicate controls, dismisses accessibly', () => {
    render(<Sidebar {...sidebarProps()} />);
    const trigger = screen.getByRole('button', { name: 'Account menu' });
    expect(trigger.textContent).toContain('12,500 / 200,000 tokens');
    fireEvent.click(trigger);
    const popover = screen.getByRole('dialog', { name: 'Account' });
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(within(popover).getByText('Dishank Aswal')).toBeTruthy();
    expect(within(popover).getByText('Personal account')).toBeTruthy();
    expect(within(popover).getByText('Document context')).toBeTruthy();
    expect(within(popover).getByText('12,500')).toBeTruthy();
    expect(within(popover).getByText(/200,000 tokens/)).toBeTruthy();
    expect(within(popover).getByText('6.25% of document context limit')).toBeTruthy();
    expect(within(popover).getByRole('progressbar').getAttribute('aria-valuenow')).toBe('12500');
    expect(within(popover).queryByText('Appearance')).toBeNull();
    expect(within(popover).queryByRole('button', { name: 'Settings' })).toBeNull();
    expect(within(popover).queryByRole('button', { name: 'Help' })).toBeNull();
    expect(within(popover).queryByRole('button', { name: /Delete account/ })).toBeNull();
    const info = within(popover).getByRole('button', { name: 'About document context' });
    expect(info.getAttribute('aria-describedby')).toBe('account-context-tooltip');
    expect(within(popover).getByRole('tooltip').textContent).toContain('not a monthly account allowance');
    expect(popover.parentElement).toBe(document.body);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Account' })).toBeNull();
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('dialog', { name: 'Account' })).toBeNull();
    fireEvent.click(trigger);
    fireEvent.click(trigger);
    expect(screen.queryByRole('dialog', { name: 'Account' })).toBeNull();
  });

  it('handles empty, small, near-limit and over-limit context accurately', () => {
    const { rerender } = render(
      <Sidebar {...sidebarProps({ selectedTokens: 0, selectedCount: 0 })} />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }));
    expect(screen.getByText('No documents selected')).toBeTruthy();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('0');

    rerender(<Sidebar {...sidebarProps({ selectedTokens: 1, selectedCount: 1 })} />);
    expect(screen.getByText('<0.01% of document context limit')).toBeTruthy();

    rerender(<Sidebar {...sidebarProps({ selectedTokens: 190000, selectedCount: 3 })} />);
    expect(screen.getByText(/95% of document context limit\. Approaching the limit\./)).toBeTruthy();

    rerender(<Sidebar {...sidebarProps({ selectedTokens: 210000, selectedCount: 3 })} />);
    expect(screen.getByText('210,000')).toBeTruthy();
    expect(screen.getByText(/105% of document context limit\. Selection is over the limit\./)).toBeTruthy();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('200000');
    expect(documentContextSummary(210000, 200000, 3).progressPercent).toBe(100);
  });

  it('syncs footer and popover when selection values change and supports collapsed mode', () => {
    const { rerender } = render(
      <Sidebar {...sidebarProps({ open: false, selectedTokens: 0, selectedCount: 0 })} />
    );
    const trigger = screen.getByRole('button', { name: 'Account menu' });
    expect(trigger.dataset.tooltip).toBe('Dishank Aswal');
    fireEvent.click(trigger);
    expect(screen.getByText('No documents selected')).toBeTruthy();
    rerender(<Sidebar {...sidebarProps({ open: false, selectedTokens: 50000, selectedCount: 1 })} />);
    expect(screen.getByText('50,000')).toBeTruthy();
    expect(screen.getByText('25% of document context limit')).toBeTruthy();
    rerender(<Sidebar {...sidebarProps({ open: false, selectedTokens: 0, selectedCount: 0 })} />);
    expect(screen.getByText('No documents selected')).toBeTruthy();
  });

  it('navigates to account and privacy settings tabs and closes', () => {
    const onOpenSettingsTab = vi.fn();
    render(<Sidebar {...sidebarProps({ onOpenSettingsTab })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }));
    fireEvent.click(screen.getByRole('button', { name: /Manage account/ }));
    expect(onOpenSettingsTab).toHaveBeenCalledWith('account');
    expect(screen.queryByRole('dialog', { name: 'Account' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }));
    fireEvent.click(screen.getByRole('button', { name: /Data & privacy/ }));
    expect(onOpenSettingsTab).toHaveBeenCalledWith('privacy');
  });

  it('signs out once with loading and error handling', async () => {
    let resolveSignOut: ((value?: unknown) => void) | undefined;
    const onSignOut = vi.fn(() => new Promise((resolve) => { resolveSignOut = resolve; }));
    render(<Sidebar {...sidebarProps({ onSignOut })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }));
    const button = screen.getByRole('button', { name: 'Sign out' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(onSignOut).toHaveBeenCalledTimes(1);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /Signing out/ }).disabled).toBe(true);
    await act(async () => { resolveSignOut?.(); });
    expect(screen.queryByRole('dialog', { name: 'Account' })).toBeNull();

    const failing = vi.fn().mockRejectedValue(new Error('Network unavailable'));
    cleanup();
    render(<Sidebar {...sidebarProps({ onSignOut: failing })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Network unavailable'));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Sign out' }).disabled).toBe(false);
  });

  it('closes on route change and truncates long names with avatar image support', () => {
    const longName = 'A very long display name that should truncate gracefully';
    const { rerender } = render(
      <Sidebar {...sidebarProps({ userDisplayName: longName, avatarUrl: 'https://example.com/a.png' })} />
    );
    const trigger = screen.getByRole('button', { name: 'Account menu' });
    expect(trigger.title).toBe('');
    const name = trigger.querySelector('.user-name-sidebar');
    Object.defineProperties(name, {
      clientWidth: { configurable: true, value: 100 },
      scrollWidth: { configurable: true, value: 250 },
    });
    fireEvent.pointerEnter(trigger);
    expect(trigger.dataset.tooltip).toBe(longName);
    Object.defineProperty(name, 'clientWidth', { configurable: true, value: 300 });
    fireEvent.pointerEnter(trigger);
    expect(trigger.dataset.tooltip).toBeUndefined();
    expect(trigger.querySelector('img')).toBeTruthy();
    fireEvent.click(trigger);
    expect(screen.getByRole('dialog', { name: 'Account' })).toBeTruthy();
    rerender(
      <Sidebar {...sidebarProps({ userDisplayName: longName, avatarUrl: 'https://example.com/a.png', view: 'documents' as const })} />
    );
    expect(screen.queryByRole('dialog', { name: 'Account' })).toBeNull();
  });
});

describe('Phase 5 settings tab routing', () => {
  const settingsProps = {
    userDisplayName: 'Dishank Aswal',
    username: 'dishankaswal',
    onSignOut: vi.fn(),
    deleteAccount: vi.fn(),
  };

  it('opens account and privacy from route values and falls back for invalid', () => {
    const { rerender } = render(<SettingsPage {...settingsProps} settingsTab="account" />);
    expect(screen.getByRole('tab', { name: /Account/ }).getAttribute('aria-selected')).toBe('true');
    rerender(<SettingsPage {...settingsProps} settingsTab="privacy" />);
    expect(screen.getByRole('tab', { name: /Data & privacy/ }).getAttribute('aria-selected')).toBe('true');
    rerender(<SettingsPage {...settingsProps} settingsTab="bogus" />);
    expect(screen.getByRole('tab', { name: /General/ }).getAttribute('aria-selected')).toBe('true');
  });

  it('reports explicit tab changes using URL tab names', () => {
    const onTabChange = vi.fn();
    render(<SettingsPage {...settingsProps} onTabChange={onTabChange} />);
    fireEvent.click(screen.getByRole('tab', { name: /Data & privacy/ }));
    expect(onTabChange).toHaveBeenCalledWith('privacy');
    fireEvent.click(screen.getByRole('tab', { name: /General/ }));
    expect(onTabChange).toHaveBeenCalledWith('general');
  });
});

describe('Phase 5.1 account popover regression', () => {
  // A real browser click is a sequence, not a lone click event.
  // The outside-dismissal handler listens on pointerdown, so the
  // full sequence must be exercised to catch immediate dismissal.
  function realisticClick(el: Element) {
    fireEvent.pointerDown(el, { pointerId: 1, button: 0 });
    fireEvent.mouseDown(el, { button: 0 });
    fireEvent.pointerUp(el, { pointerId: 1, button: 0 });
    fireEvent.mouseUp(el, { button: 0 });
    fireEvent.click(el, { button: 0 });
  }

  function mockFooterRect(trigger: HTMLElement, left = 12) {
    trigger.getBoundingClientRect = () => ({
      left, top: 730, right: left + 236, bottom: 780,
      width: 236, height: 50, x: left, y: 730, toJSON() {},
    });
  }

  it('stacks above the authenticated shell it is portalled out of', () => {
    // Root cause of the regression: .fullscreen-chat is fixed with
    // z-index 9999 and the popover is portalled to document.body,
    // outside that stacking context. At z-index 120 it mounted
    // behind the entire application and never appeared.
    const shell = readFileSync('src/index.css', 'utf8');
    const css = readFileSync('src/styles/sidebar.css', 'utf8');
    const shellZ = Number(must(shell.match(/\.fullscreen-chat \{[^}]*z-index: (\d+)/))[1]);
    const popoverZ = Number(must(css.match(/\.account-popover \{[^}]*z-index: (\d+)/))[1]);
    expect(shellZ).toBe(9999);
    expect(popoverZ).toBeGreaterThan(shellZ);
  });

  it.each(['home', 'documents', 'settings', 'help'])(
    'opens with a realistic click sequence on the %s route, both themes',
    (view) => {
      for (const theme of ['light', 'dark']) {
        document.documentElement.dataset.theme = theme;
        render(<Sidebar {...sidebarProps({ view })} />);
        const trigger = screen.getByRole('button', { name: 'Account menu' });
        mockFooterRect(trigger);
        realisticClick(trigger);
        const popover = screen.getByRole('dialog', { name: 'Account' });
        expect(trigger.getAttribute('aria-expanded')).toBe('true');
        expect(popover.parentElement).toBe(document.body);
        // Positioned above the footer (bottom offset clears it by 7px).
        expect(popover.style.bottom).toBe('77px');
        expect(popover.style.left).toBe('12px');
        expect(within(popover).getByText('Personal account')).toBeTruthy();
        expect(within(popover).getByText('12,500')).toBeTruthy();
        // Clicking the trigger again closes, without reopening.
        realisticClick(trigger);
        expect(screen.queryByRole('dialog', { name: 'Account' })).toBeNull();
        expect(trigger.getAttribute('aria-expanded')).toBe('false');
        cleanup();
      }
    }
  );

  it('does not immediately dismiss, and outside/Escape/keyboard work', () => {
    render(<Sidebar {...sidebarProps()} />);
    const trigger = screen.getByRole('button', { name: 'Account menu' });
    mockFooterRect(trigger);
    realisticClick(trigger);
    expect(screen.getByRole('dialog', { name: 'Account' })).toBeTruthy();
    // Pointer down inside the popover must not dismiss it.
    fireEvent.pointerDown(screen.getByText('Document context'), { pointerId: 1, button: 0 });
    expect(screen.getByRole('dialog', { name: 'Account' })).toBeTruthy();
    // Outside realistic sequence closes.
    realisticClick(document.body);
    expect(screen.queryByRole('dialog', { name: 'Account' })).toBeNull();
    // Keyboard: Enter and Space activate a native button via click.
    trigger.focus();
    fireEvent.keyDown(trigger, { key: 'Enter' });
    fireEvent.click(trigger);
    expect(screen.getByRole('dialog', { name: 'Account' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Account' })).toBeNull();
    expect(document.activeElement).toBe(trigger);
    fireEvent.keyDown(trigger, { key: ' ' });
    fireEvent.keyUp(trigger, { key: ' ' });
    fireEvent.click(trigger);
    expect(screen.getByRole('dialog', { name: 'Account' })).toBeTruthy();
  });

  it('opens collapsed and actions work with realistic clicks', async () => {
    const onOpenSettingsTab = vi.fn();
    const onSignOut = vi.fn().mockResolvedValue(undefined);
    render(<Sidebar {...sidebarProps({ open: false, onOpenSettingsTab, onSignOut })} />);
    const trigger = screen.getByRole('button', { name: 'Account menu' });
    mockFooterRect(trigger, 8);
    realisticClick(trigger);
    const popover = screen.getByRole('dialog', { name: 'Account' });
    expect(popover.style.left).toBe('8px');
    realisticClick(within(popover).getByRole('button', { name: /Manage account/ }));
    expect(onOpenSettingsTab).toHaveBeenCalledWith('account');
    expect(screen.queryByRole('dialog', { name: 'Account' })).toBeNull();

    realisticClick(trigger);
    realisticClick(screen.getByRole('button', { name: /Data & privacy/ }));
    expect(onOpenSettingsTab).toHaveBeenCalledWith('privacy');

    realisticClick(trigger);
    realisticClick(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(onSignOut).toHaveBeenCalledTimes(1));
  });
});

describe('Phase 5 palette and dimensions', () => {
  it('defines exact account tokens and popover dimensions', () => {
    const tokens = readFileSync('src/styles/design-system.css', 'utf8');
    const css = readFileSync('src/styles/sidebar.css', 'utf8');
    for (const value of [
      '--account-popover: #FFFFFF;', '--account-popover: #202020;',
      '--account-popover-border: #E4E4E7;', '--account-popover-border: #383838;',
      '--account-menu-hover: #EFEFF1;', '--account-menu-hover: #292929;',
      '--account-avatar-bg: #E8E8EB;', '--account-avatar-bg: #383838;',
      '--progress-track: #E4E4E7;', '--progress-track: #383838;',
      '--warning-text: #92400E;', '--warning-text: #FBBF24;',
      '--focus-indicator: #2563EB;', '--focus-indicator: #60A5FA;',
    ]) expect(tokens).toContain(value);
    expect(css).toContain('width: 276px');
    expect(css).toContain('height: 50px');
    expect(css).toContain('width: 38px');
    expect(css).toContain('height: 5px');
    expect(css).toContain('font-size: 23px');
    expect(css).toContain('prefers-reduced-motion');
    expect(css).not.toContain('linear-gradient');
  });
});
