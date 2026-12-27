// @vitest-environment jsdom
import { createRef } from 'react';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import Sidebar, { chatGroupLabel, groupChats } from '../src/components/chat/Sidebar.tsx';
import Composer from '../src/components/chat/Composer.tsx';
import MessageList from '../src/components/chat/MessageList.tsx';
import {
  resolveTheme,
  setThemePreference,
  storedThemePreference,
} from '../src/utils/theme.ts';
import { must } from './helpers/dom.ts';

vi.mock('../src/supabaseClient.ts', () => ({
  default: { auth: {}, from: vi.fn(), rpc: vi.fn() },
}));

const now = new Date();
now.setHours(12, 0, 0, 0);
const daysAgo = (days: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - days, 12).toISOString();
const chats = [
  { id: 'today', title: 'Today chat', updated_at: daysAgo(0) },
  { id: 'yesterday', title: 'Yesterday chat', updated_at: daysAgo(1) },
  { id: 'week', title: 'Week chat', updated_at: daysAgo(7) },
  { id: 'month', title: 'Month chat', updated_at: daysAgo(30) },
  { id: 'older', title: 'Older chat', updated_at: daysAgo(31) },
];

function sidebarProps(overrides = {}) {
  return {
    open: true,
    chats,
    currentChatId: 'today',
    selectedTokens: 120,
    userDisplayName: 'Dishank Aswal',
    view: 'home' as const,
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
});
afterEach(() => cleanup());

describe('proposed workspace sidebar', () => {
  it('groups actual conversations by timestamp boundaries', () => {
    expect(chatGroupLabel(daysAgo(0), now)).toBe('Today');
    expect(chatGroupLabel(daysAgo(1), now)).toBe('Yesterday');
    expect(chatGroupLabel(daysAgo(7), now)).toBe('Previous 7 Days');
    expect(chatGroupLabel(daysAgo(8), now)).toBe('Previous 30 Days');
    expect(chatGroupLabel(daysAgo(30), now)).toBe('Previous 30 Days');
    expect(chatGroupLabel(daysAgo(31), now)).toBe('Older');
    expect(groupChats(chats, now).map((group) => group.label)).toEqual([
      'Today',
      'Yesterday',
      'Previous 7 Days',
      'Previous 30 Days',
      'Older',
    ]);
  });

  it('renders the exact navigation order, account and token usage', () => {
    const props = sidebarProps();
    const { container } = render(<Sidebar {...props} />);
    const text = container.textContent;
    const order = [
      'DocChat',
      'Personal workspace',
      'New chat',
      'Search chats',
      'My documents',
      'Today',
      'Yesterday',
      'Previous 7 Days',
      'Previous 30 Days',
      'Older',
      'Settings',
      'Help',
      'Dark mode',
      'Dishank Aswal',
      '120 / 200,000 tokens',
    ];
    order.reduce((position, label) => {
      const next = text.indexOf(label, position);
      expect(next, label).toBeGreaterThanOrEqual(position);
      return next + label.length;
    }, 0);

    expect(screen.queryByRole('button', { name: 'Knowledge' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'My documents' }));
    expect(props.onNavigate).toHaveBeenCalledWith('documents');
  });

  it('renames and deletes through the three-dot menu', async () => {
    const props = sidebarProps();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<Sidebar {...props} />);
    fireEvent.click(screen.getByRole('button', { name: 'Chat actions for Today chat' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Rename/ }));
    const input = screen.getByLabelText('Rename Today chat');
    fireEvent.change(input, { target: { value: 'Renamed chat' } });
    fireEvent.blur(input);
    expect(props.onRenameChat).toHaveBeenCalledWith('today', 'Renamed chat');

    fireEvent.click(screen.getByRole('button', { name: 'Chat actions for Yesterday chat' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Delete/ }));
    expect(props.onDeleteChat).toHaveBeenCalledWith('yesterday');
  });

  it('supports collapsed tooltips and Light and Dark themes', () => {
    const { container, rerender } = render(<Sidebar {...sidebarProps({ open: false })} />);
    expect(must(container.querySelector('.minimalist-sidebar')).className).toContain('collapsed');
    expect(screen.getByRole('button', { name: 'New chat' }).dataset.tooltip).toMatch(/^New chat \((⌘|Ctrl)\+K\)$/);
    expect(screen.getByRole('button', { name: 'Search chats' }).dataset.tooltip).toBe('Search chats');

    rerender(<Sidebar {...sidebarProps()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Switch to dark mode' }));
    expect(localStorage.getItem('docchat-theme')).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(screen.getByRole('button', { name: 'Switch to light mode' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }));
    expect(screen.queryByText('Appearance')).toBeNull();
    expect(screen.getByRole('button', { name: /Manage account/ })).toBeTruthy();
    // System is an explicit stored preference, resolved via the OS.
    localStorage.setItem('docchat-theme', 'system');
    expect(storedThemePreference()).toBe('system');
    setThemePreference('system');
    expect(localStorage.getItem('docchat-theme')).toBe('system');
  });
});

describe('theme preference', () => {
  it('defaults to light, follows the OS only under System and persists choices', () => {
    expect(storedThemePreference()).toBe('light');
    // No matchMedia in jsdom here, so System resolves light; the
    // dark-OS case is covered in themeDefault.test.jsx.
    expect(resolveTheme('system')).toBe('light');
    expect(resolveTheme('dark')).toBe('dark');
    expect(resolveTheme(undefined)).toBe('light');
    expect(setThemePreference('dark')).toBe('dark');
    expect(storedThemePreference()).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(setThemePreference('light')).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    const init = readFileSync('public/theme-init.js', 'utf8');
    expect(init).toContain("localStorage.getItem('docchat-theme')");
    expect(init).toContain('prefers-color-scheme');
    expect(init).toContain('matchMedia');
  });
});

describe('proposed welcome and composer', () => {
  it('shows the exact welcome copy and wires all three suggestions', () => {
    const onSendPrompt = vi.fn();
    render(
      <MessageList
        messages={[]} loading={false}
        copiedIndex={undefined}
        onSendPrompt={onSendPrompt} onCopy={vi.fn()} onRegenerate={vi.fn()}
        onOpenCitation={vi.fn()}
      />
    );
    expect(screen.getByRole('heading', { name: 'Ready when you are.' })).toBeTruthy();
    expect(screen.getByText(
      'Ask questions about your documents and get answers with cited sources.'
    )).toBeTruthy();
    expect(screen.getByText('Upload a document')).toBeTruthy();
    for (const label of [
      'Summarise my documents',
      'Find important deadlines',
      'Extract key information',
    ]) {
      fireEvent.click(screen.getByRole('button', { name: label }));
      expect(onSendPrompt).toHaveBeenCalledWith(label);
    }
  });

  it('shows selected/available count and opens the unified selector', () => {
    const files = [
      { file_type: 'application/pdf', file_size: 1024, token_estimate: 100, indexed_at: null, index_truncated: false, chunk_count: 1, storage_path: null, ingestion_status: 'ready' as const, ingestion_error: null, extraction_method: 'verbatim' as const, created_at: null,  id: 'f1', file_name: 'Report.pdf', page_count: 8 },
      { file_type: 'application/pdf', file_size: 1024, token_estimate: 100, indexed_at: null, index_truncated: false, chunk_count: 1, storage_path: null, ingestion_status: 'ready' as const, ingestion_error: null, extraction_method: 'verbatim' as const, created_at: null,  id: 'f2', file_name: 'Notes.txt', page_count: null },
    ];
    render(
      <Composer
        ref={createRef()} input="" loading={false} failedQuestion=""
        onInput={vi.fn()} onSend={vi.fn()} onStop={vi.fn()} onRetry={vi.fn()}
        files={files} selectedFiles={[]} wouldExceedLimit={() => false}
        onToggleFile={vi.fn()} onUploadFile={vi.fn()}
      />
    );
    const trigger = screen.getByRole('button', { name: 'Documents, 0 of 2 documents selected' });
    expect(trigger.textContent).toContain('0/2');
    fireEvent.click(trigger);
    expect(screen.getByRole('dialog', { name: 'Select documents' })).toBeTruthy();
    expect(screen.getByPlaceholderText('How can DocChat help you?')).toBeTruthy();
    expect(screen.getByText(
      'DocChat can make mistakes. Please review critical information using the cited sources.'
    )).toBeTruthy();
  });
});

describe('proposed workspace design tokens and dimensions', () => {
  it('uses every exact palette value through semantic tokens', () => {
    const tokens = readFileSync('src/styles/design-system.css', 'utf8');
    for (const value of [
      '#FFFFFF', '#0D0D0D', '#F7F7F8', '#151515', '#18181B', '#EEEEEE',
      '#52525B', '#BBBBBB', '#71717A', '#999999', '#E8E8EB', '#292929',
      '#EFEFF1', '#222222', '#E4E4E7', '#333333', '#AAAAAA', '#1C1C1C',
      '#202020', '#F0F0F2', '#272727', '#2563EB', '#1D4ED8', '#DC2626',
      '#F87171',
    ]) {
      expect(tokens).toContain(value);
    }
    expect(tokens).toContain('--composer:');
    expect(tokens).toContain('--user-bubble:');
    expect(tokens).toContain('--avatar:');
  });

  it('keeps the flat layout, dimensions and responsive rules', () => {
    const css = readFileSync('src/styles/workspace.css', 'utf8');
    const sidebarCss = readFileSync('src/styles/sidebar.css', 'utf8');
    expect(css).toContain('height: 100dvh');
    expect(css).toContain('border-radius: 0');
    expect(css).toContain('max-width: 800px');
    expect(css).toContain('border-radius: 16px');
    expect(css).toContain('font-size: 30px');
    expect(css).toContain('@media (max-width: 768px)');
    expect(css).toContain('@media (max-width: 480px)');
    expect(css).not.toContain('linear-gradient');
    expect(sidebarCss).toContain('padding: 12px');
    expect(sidebarCss).toContain('height: 36px');
    expect(sidebarCss).toContain('font-size: 14px');
    expect(sidebarCss).toContain('font-size: 12px');
    expect(sidebarCss).toContain('overflow-y: auto');
  });

  it('keeps expanded nav labels untruncated and sidebar text readable', () => {
    const sidebarCss = readFileSync('src/styles/sidebar.css', 'utf8');
    // Legacy `.sidebar-nav button span { width: 1.25rem }` truncated
    // labels to one letter; the scoped refinement must reset it.
    expect(sidebarCss).toContain(
      '.fullscreen-chat.proposed-layout .minimalist-sidebar .sidebar-nav-item .sidebar-label'
    );
    expect(sidebarCss).toContain('width: auto');
    expect(sidebarCss).toContain('overflow: visible');
    expect(sidebarCss).toContain('text-overflow: clip');
    // Conversation titles still truncate, account text uses tokens.
    expect(sidebarCss).toContain('.sidebar-chat-title');
    expect(sidebarCss).toContain('text-overflow: ellipsis');
    expect(sidebarCss).toContain(
      '.sidebar-account .user-name-sidebar'
    );
    expect(sidebarCss).toContain('color: var(--foreground)');
    expect(sidebarCss).toContain('color: var(--muted-foreground)');
    expect(sidebarCss).toContain('text-shadow: none');
  });

  it('stretches the composer toolbar with send pinned right', () => {
    const css = readFileSync('src/styles/workspace.css', 'utf8');
    expect(css).toContain('align-items: stretch');
    expect(css).toContain(
      '.fullscreen-chat.proposed-layout .composer-toolbar'
    );
    expect(css).toContain('width: 100%');
    expect(css).toContain('justify-content: space-between');
    expect(css).toContain('margin-right: auto');
    expect(css).toContain('background: var(--primary)');
    expect(css).toContain('background: var(--sidebar-accent)');
  });
});
