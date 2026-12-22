// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import Sidebar from '../src/components/chat/Sidebar.jsx';
import MessageList from '../src/components/chat/MessageList.jsx';

vi.mock('../src/supabaseClient.js', () => ({
  default: { auth: {}, from: vi.fn(), rpc: vi.fn() },
}));

const chats = [
  { id: 'a', title: 'Lease overview', updated_at: new Date().toISOString() },
  { id: 'b', title: 'Important dates', updated_at: new Date(Date.now() - 86400000).toISOString() },
];

function sidebarProps(overrides = {}) {
  return {
    open: true,
    chats,
    currentChatId: 'a',
    selectedTokens: 0,
    selectedCount: 0,
    userDisplayName: 'Dishank Aswal',
    view: 'home',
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
});
afterEach(() => cleanup());

describe('workspace and sidebar refinement', () => {
  it('keeps branding, primary nav, history icons, footer and token summary', () => {
    const props = sidebarProps();
    const { container } = render(<Sidebar {...props} />);
    expect(screen.getByText('DocChat')).toBeTruthy();
    expect(screen.getByText('Personal workspace')).toBeTruthy();
    expect(screen.getByText('0 / 200,000 tokens')).toBeTruthy();
    expect(container.querySelectorAll('.sidebar-chat-icon svg')).toHaveLength(2);
    expect(container.querySelector('.sidebar-chat-item.active')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
    expect(props.onNewChat).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Search Chats' }));
    expect(screen.getByLabelText('Search chats')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Search chats'), { target: { value: 'lease' } });
    expect(screen.getByText('Lease overview')).toBeTruthy();
    expect(screen.queryByText('Important dates')).toBeNull();
  });

  it('collapsed rail keeps tooltips, theme, account and expand control', () => {
    const props = sidebarProps({ open: false });
    const { container } = render(<Sidebar {...props} />);
    expect(container.querySelector('.minimalist-sidebar.collapsed')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Expand sidebar' }).dataset.tooltip)
      .toBe('Expand sidebar');
    expect(screen.getByRole('button', { name: 'Settings' }).dataset.tooltip).toBe('Settings');
    expect(screen.getByRole('button', { name: 'Help' }).dataset.tooltip).toBe('Help');
    expect(screen.getByRole('button', { name: 'Switch to dark mode' }).dataset.tooltip)
      .toBe('Dark mode');
    expect(screen.getByRole('button', { name: 'Account menu' }).dataset.tooltip)
      .toBe('Dishank Aswal');
    fireEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }));
    expect(props.onExpand).toHaveBeenCalled();
  });

  it('empty state keeps exact copy, upload action and icon prompt cards', () => {
    const onSendPrompt = vi.fn();
    const { container } = render(
      <MessageList
        messages={[]} loading={false} copiedIndex={null}
        onSendPrompt={onSendPrompt} onCopy={vi.fn()} onRegenerate={vi.fn()}
        onOpenCitation={vi.fn()}
      />
    );
    expect(screen.getByRole('heading', { name: 'Ready when you are.' })).toBeTruthy();
    expect(screen.getByText(
      'Ask questions about your documents and get answers with cited sources.'
    )).toBeTruthy();
    expect(screen.getByText('Upload a document')).toBeTruthy();
    expect(container.querySelectorAll('.suggestion-icon svg')).toHaveLength(3);
    expect(container.querySelectorAll('.suggestion-arrow')).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Find important deadlines' }));
    expect(onSendPrompt).toHaveBeenCalledWith('Find important deadlines');
  });

  it('refinement CSS uses blue primary, tint active states and reduced motion', () => {
    const sidebar = readFileSync('src/styles/sidebar.css', 'utf8');
    const workspace = readFileSync('src/styles/workspace.css', 'utf8');
    const tokens = readFileSync('src/styles/design-system.css', 'utf8');
    expect(tokens).toContain('--accent-tint: #EFF6FF');
    expect(tokens).toContain('--accent-tint: #1E293B');
    expect(sidebar).toContain('width 220ms');
    expect(sidebar).toMatch(/sidebar-new-chat-btn \{[^}]*background: var\(--primary\)/s);
    expect(sidebar).toMatch(/sidebar-chat-item\.active \{[^}]*background: var\(--accent-tint\)/s);
    expect(workspace).toMatch(/suggestion-card:hover:not\(:disabled\) \{[^}]*color: var\(--foreground\)/s);
    expect(workspace).toContain('@media (prefers-reduced-motion: reduce)');
    // No signature cursor or fluid effects in the authenticated workspace.
    expect(sidebar).not.toContain('lp-fluid');
    expect(workspace).not.toContain('lp-fluid');
  });

  it('persists desktop sidebar state without affecting mobile default', () => {
    const shell = readFileSync('src/components/ChatInterface.jsx', 'utf8');
    expect(shell).toContain("localStorage.getItem('docchat-sidebar-open')");
    expect(shell).toContain("localStorage.setItem('docchat-sidebar-open'");
    expect(shell).toContain('window.innerWidth <= 768');
  });
});
