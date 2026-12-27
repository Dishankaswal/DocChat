// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';

vi.mock('../src/supabaseClient.ts', () => ({
  default: { auth: {}, from: vi.fn(), rpc: vi.fn() },
}));

import Sidebar from '../src/components/chat/Sidebar.tsx';
import { conversationStatusFor } from '../src/components/ChatInterface.tsx';
import { must } from './helpers/dom.ts';

const chats = [
  { id: 'old', title: 'Old lease notes', updated_at: '2026-12-20T10:00:00Z' },
  { id: 'new', title: 'Tax summary', updated_at: '2026-12-24T10:00:00Z' },
  { id: 'mid', title: 'Lease questions', updated_at: '2026-12-22T10:00:00Z' },
];

function sidebarProps(overrides = {}) {
  return {
    open: true,
    chats,
    currentChatId: 'new',
    selectedTokens: 0,
    userDisplayName: 'Dishank Aswal',
    view: 'home' as const,
    onNavigate: vi.fn(),
    onNewChat: vi.fn(),
    onLoadChat: vi.fn(),
    onRenameChat: vi.fn(),
    onDeleteChat: vi.fn(),
    onCollapse: vi.fn(),
    ...overrides,
  };
}

const openSearch = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Search chats' }));
  return screen.getByRole('dialog', { name: 'Search chats' });
};

beforeEach(() => {
  localStorage.clear();
  document.documentElement.dataset.theme = 'light';
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(() => cleanup());

describe('search chats dialog', () => {
  it('opens a centred portal dialog with recent chats, no inline search', () => {
    const { container } = render(<Sidebar {...sidebarProps()} />);
    expect(container.querySelector('.sidebar-chat-search')).toBeNull();
    const trigger = screen.getByRole('button', { name: 'Search chats' });
    expect(trigger.getAttribute('aria-haspopup')).toBe('dialog');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    const dialog = openSearch();
    // Portalled to body, above the shell, not inside the sidebar.
    expect(must(dialog.closest('.chat-search-overlay')).parentElement).toBe(document.body);
    expect(must(container.querySelector<HTMLElement>('[data-slot="sidebar"]')).contains(dialog)).toBe(false);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(within(dialog).getByText('Recent')).toBeTruthy();
    // Recent first, regardless of sidebar group order.
    expect(within(dialog).getAllByRole('option').map((o) => o.textContent))
      .toEqual(['Tax summary', 'Lease questions', 'Old lease notes']);
    const input = within(dialog).getByLabelText('Search chat history');
    expect(document.activeElement).toBe(input);
    expect(input.getAttribute('aria-activedescendant'))
      .toBe(within(dialog).getAllByRole('option')[0].id);
  });

  it('filters, shows empty state and selects with arrows and Enter', () => {
    const props = sidebarProps();
    render(<Sidebar {...props} />);
    const dialog = openSearch();
    const input = within(dialog).getByLabelText('Search chat history');

    fireEvent.change(input, { target: { value: 'lease' } });
    expect(within(dialog).getAllByRole('option').map((o) => o.textContent))
      .toEqual(['Lease questions', 'Old lease notes']);
    expect(within(dialog).getByText('Results')).toBeTruthy();

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(within(dialog).getAllByRole('option')[1].getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(input, { key: 'ArrowDown' }); // wraps
    expect(within(dialog).getAllByRole('option')[0].getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(input, { key: 'ArrowUp' }); // wraps back
    expect(within(dialog).getAllByRole('option')[1].getAttribute('aria-selected')).toBe('true');

    fireEvent.keyDown(input, { key: 'Enter' });
    expect(props.onLoadChat).toHaveBeenCalledWith('old');
    expect(screen.queryByRole('dialog', { name: 'Search chats' })).toBeNull();
    expect(document.activeElement)
      .toBe(screen.getByRole('button', { name: 'Search chats' }));

    const reopened = openSearch();
    const input2 = within(reopened).getByLabelText<HTMLInputElement>('Search chat history');
    expect(input2.value).toBe('');
    fireEvent.change(input2, { target: { value: 'zzz' } });
    expect(within(reopened).getByText('No chats match your search.')).toBeTruthy();
    expect(within(reopened).queryAllByRole('option')).toHaveLength(0);
    fireEvent.keyDown(input2, { key: 'Enter' });
    expect(props.onLoadChat).toHaveBeenCalledTimes(1);
  });

  it('closes on Escape, outside click and the close button, returning focus', () => {
    vi.useFakeTimers();
    render(<Sidebar {...sidebarProps()} />);
    const trigger = screen.getByRole('button', { name: 'Search chats' });

    let dialog = openSearch();
    fireEvent.keyDown(within(dialog).getByLabelText('Search chat history'), { key: 'Escape' });
    act(() => vi.advanceTimersByTime(180));
    expect(screen.queryByRole('dialog', { name: 'Search chats' })).toBeNull();
    expect(document.activeElement).toBe(trigger);

    dialog = openSearch();
    fireEvent.mouseDown(must(dialog.closest('.chat-search-overlay')));
    act(() => vi.advanceTimersByTime(180));
    expect(screen.queryByRole('dialog', { name: 'Search chats' })).toBeNull();
    expect(document.activeElement).toBe(trigger);

    dialog = openSearch();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close search' }));
    act(() => vi.advanceTimersByTime(180));
    expect(screen.queryByRole('dialog', { name: 'Search chats' })).toBeNull();
    expect(document.activeElement).toBe(trigger);
    vi.useRealTimers();
  });

  it('opens from the collapsed rail without expanding it and handles no chats', () => {
    const { container } = render(
      <Sidebar {...sidebarProps({ open: false, chats: [], currentChatId: null })} />
    );
    const dialog = openSearch();
    expect(must(container.querySelector<HTMLElement>('[data-slot="sidebar"]')).dataset.state).toBe('collapsed');
    expect(within(dialog).getByText('No chat history yet')).toBeTruthy();
  });

  it('clicking a result opens that chat', () => {
    const props = sidebarProps();
    render(<Sidebar {...props} />);
    const dialog = openSearch();
    fireEvent.click(within(dialog).getByRole('option', { name: /Lease questions/ }));
    expect(props.onLoadChat).toHaveBeenCalledWith('mid');
    expect(screen.queryByRole('dialog', { name: 'Search chats' })).toBeNull();
  });
});

describe('chat switching status derivation', () => {
  const base = {
    routeChatId: null as string | null,
    currentChatId: null as string | null,
    conversationLoad: { id: null as string | null, status: 'ready' as const },
    loadedRouteChatId: null as string | null,
  };
  it('never shows welcome or the previous chat while switching', () => {
    // Direct load / switch to an existing chat: loading placeholder.
    expect(conversationStatusFor({ ...base, routeChatId: 'b', currentChatId: 'a' }))
      .toBe('loading');
    expect(conversationStatusFor({
      ...base, routeChatId: 'b', currentChatId: null,
      conversationLoad: { id: 'b', status: 'loading' as const },
    })).toBe('loading');
    // Ready only when the routed chat is the loaded one.
    expect(conversationStatusFor({
      ...base, routeChatId: 'b', currentChatId: 'b',
      conversationLoad: { id: 'b', status: 'ready' as const },
    })).toBe('ready');
    expect(conversationStatusFor({
      ...base, routeChatId: 'b',
      conversationLoad: { id: 'b', status: 'error' as const },
    })).toBe('error');
    // Back to /app from a route-loaded chat: placeholder, not stale.
    expect(conversationStatusFor({
      ...base, currentChatId: 'a', loadedRouteChatId: 'a',
    })).toBe('loading');
    // Freshly saved chat on /app and a genuine new chat stay ready.
    expect(conversationStatusFor({ ...base, currentChatId: 'a' })).toBe('ready');
    expect(conversationStatusFor(base)).toBe('ready');
  });
});

describe('stability and delete-hover CSS', () => {
  const css = (path: string) => readFileSync(path, 'utf8');

  it('search dialog uses the reference dimensions above the shell', () => {
    const sidebar = css('src/styles/sidebar.css');
    expect(sidebar).toContain('width: min(470px, calc(100vw - 32px))');
    expect(sidebar).toContain('border-radius: 14px');
    expect(sidebar).toContain('box-shadow:');
    expect(sidebar).toContain('z-index: 10020');
    expect(sidebar).toContain('align-items: start');
    expect(sidebar).toContain('transition: height var(--motion-base) var(--ease-standard)');
    expect(sidebar).toContain('.chat-search-body-inner');
    expect(sidebar).toContain('overscroll-behavior: contain');
    expect(sidebar).not.toContain('.sidebar-chat-search');
    expect(css('src/index.css')).not.toContain('.sidebar-chat-search');
    expect(css('src/components/chat/Sidebar.tsx')).not.toContain('sidebar-chat-search');
  });

  it('delete actions hover red with white text over 150ms everywhere', () => {
    for (const path of [
      'src/styles/sidebar.css',
      'src/styles/workspace.css',
      'src/styles/documents.css',
      'src/styles/settings.css',
    ]) {
      const text = css(path);
      expect(text, path).toContain('background: var(--destructive-solid)');
      expect(text, path).toContain('color: #FFFFFF');
      expect(text, path).toContain('var(--motion-fast) var(--ease-standard)');
    }
    expect(css('src/styles/sidebar.css'))
      .toContain('button.destructive:hover');
    expect(css('src/styles/settings.css'))
      .toContain('.settings-btn-destructive-outline:hover:not(:disabled)');
  });

  it('scroll regions reserve their gutter and settings dimensions are stable', () => {
    for (const path of [
      'src/styles/sidebar.css',
      'src/styles/workspace.css',
      'src/styles/documents.css',
      'src/styles/settings.css',
      'src/styles/help.css',
    ]) {
      expect(css(path), path).toContain('scrollbar-gutter: stable');
    }
    const settings = css('src/styles/settings.css');
    expect(settings).toContain('grid-template-columns: repeat(3, minmax(0, 240px))');
    expect(settings).toContain('.settings-preview-system');
    expect(settings).toContain('.settings-appearance-check-hidden');
    // No active-only tab weight bump resizing the tab row.
    expect(settings).not.toMatch(/\.settings-tab\.active \{[^}]*font-weight/);
  });
});
