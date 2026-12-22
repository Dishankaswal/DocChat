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

  it('visual fidelity: exact dimensions, typography and single neutral toggle', () => {
    const style = document.createElement('style');
    style.textContent = [
      readFileSync('src/styles/design-system.css', 'utf8'),
      readFileSync('src/index.css', 'utf8'),
      readFileSync('src/styles/sidebar.css', 'utf8'),
      readFileSync('src/styles/workspace.css', 'utf8'),
    ].join('\n');
    document.head.appendChild(style);
    try {
      const { container } = render(
        <div className="fullscreen-chat anything-layout proposed-layout documents-mode">
          <Sidebar {...sidebarProps()} />
          <div className="chat-topbar">
            <button type="button" className="sidebar-toggle sidebar-mobile-toggle" aria-label="Open sidebar" />
          </div>
          <MessageList
            messages={[]} loading={false} copiedIndex={null}
            onSendPrompt={vi.fn()} onCopy={vi.fn()} onRegenerate={vi.fn()}
            onOpenCitation={vi.fn()}
          />
        </div>
      );
      const cs = (sel) => window.getComputedStyle(container.querySelector(sel));
      expect(cs('.minimalist-sidebar').width).toBe('218px');
      expect(cs('.sidebar-nav-item').height).toBe('36px');
      expect(cs('.sidebar-nav-item').fontSize).toBe('13px');
      expect(cs('.sidebar-new-chat-btn').height).toBe('38px');
      expect(cs('.sidebar-chat-item').height).toBe('34px');
      expect(cs('.sidebar-chat-main').fontSize).toBe('12px');
      expect(cs('.sidebar-collapse-btn').width).toBe('32px');
      expect(['transparent', 'rgba(0, 0, 0, 0)']).toContain(cs('.sidebar-collapse-btn').backgroundColor);
      // Duplicate topbar toggle stays hidden on desktop, even in
      // documents mode; the sidebar button is the only toggle.
      expect(cs('.sidebar-mobile-toggle').display).toBe('none');
      expect(container.querySelectorAll('.sidebar-collapse-btn')).toHaveLength(1);
      expect(cs('.chat-topbar').height).toBe('56px');
      expect(cs('.chat-empty-state').maxWidth).toBe('500px');
      expect(cs('.welcome-icon').width).toBe('50px');
      expect(cs('.welcome-icon').height).toBe('50px');
      expect(cs('.chat-empty-state h1').fontSize).toBe('28px');
      expect(cs('.sample-prompts').maxWidth).toBe('415px');
      expect(cs('.suggestion-card').borderRadius).toBe('10px');
      expect(cs('.suggestion-card').minHeight).toBe('45px');
    } finally {
      style.remove();
    }
    // Collapsed rail width token.
    const tokens = readFileSync('src/styles/design-system.css', 'utf8');
    expect(tokens).toContain('--ds-sidebar-width: 218px');
    expect(tokens).toContain('--ds-sidebar-collapsed-width: 58px');
  });
});
