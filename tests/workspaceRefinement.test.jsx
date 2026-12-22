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
    fireEvent.click(screen.getByRole('button', { name: 'Search chats' }));
    expect(screen.getByLabelText('Search chat history')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Search chat history'), { target: { value: 'lease' } });
    expect(screen.getByText('Lease overview')).toBeTruthy();
    expect(screen.queryByText('Important dates')).toBeNull();
  });

  it('collapsed rail keeps tooltips, theme, account and expand control', () => {
    const props = sidebarProps({ open: false });
    const { container } = render(<Sidebar {...props} />);
    expect(container.querySelector('.minimalist-sidebar.collapsed')).toBeTruthy();
    // Toggle lives in the topbar, not the rail.
    expect(screen.queryByRole('button', { name: 'Expand sidebar' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Settings' }).dataset.tooltip).toBe('Settings');
    expect(screen.getByRole('button', { name: 'Help' }).dataset.tooltip).toBe('Help');
    expect(screen.getByRole('button', { name: 'Switch to dark mode' }).dataset.tooltip)
      .toBe('Dark mode');
    expect(screen.getByRole('button', { name: 'Account menu' }).dataset.tooltip)
      .toBe('Dishank Aswal');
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
            <button type="button" className="sidebar-toggle sidebar-topbar-toggle" aria-label="Collapse sidebar" />
          </div>
          <div className="chat-input-area">
            <div className="input-wrapper">
              <span className="selected-doc-chip">lease.pdf</span>
              <textarea aria-label="Message" />
              <div className="composer-toolbar">
                <div className="composer-tools-left">
                  <label className="composer-attach-btn" aria-label="Attach document" />
                  <button type="button" className="composer-tool-btn">Documents <span className="sources-count">0/5</span></button>
                </div>
                <button type="button" className="send-btn" aria-label="Send message" disabled />
              </div>
            </div>
            <p className="composer-hint">DocChat can make mistakes.</p>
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
      // Single toggle in the topbar, subtle neutral icon button.
      expect(cs('.sidebar-topbar-toggle').width).toBe('32px');
      expect(cs('.sidebar-topbar-toggle').height).toBe('32px');
      expect(cs('.sidebar-topbar-toggle').borderRadius).toBe('7px');
      expect(['transparent', 'rgba(0, 0, 0, 0)']).toContain(cs('.sidebar-topbar-toggle').backgroundColor);
      expect(container.querySelectorAll('.sidebar-collapse-btn')).toHaveLength(0);
      // Composer geometry and controls match the reference.
      expect(cs('.input-wrapper').maxWidth).toBe('642px');
      expect(cs('.input-wrapper').borderRadius).toBe('14px');
      expect(cs('.input-wrapper').paddingTop).toBe('12px');
      expect(cs('.input-wrapper textarea').minHeight).toBe('42px');
      expect(cs('.input-wrapper textarea').fontSize).toBe('13px');
      expect(cs('.composer-attach-btn').width).toBe('32px');
      expect(cs('.composer-attach-btn').borderRadius).toBe('50%');
      expect(cs('.composer-tool-btn').height).toBe('32px');
      expect(cs('.composer-tool-btn').fontSize).toBe('12px');
      expect(cs('.sources-count').fontSize).toBe('11px');
      expect(cs('.send-btn').width).toBe('33px');
      expect(cs('.send-btn').height).toBe('33px');
      expect(cs('.selected-doc-chip').borderRadius).toBe('6px');
      expect(cs('.selected-doc-chip').fontSize).toBe('11px');
      expect(cs('.composer-hint').fontSize).toBe('10px');
      // Reference palette scoped to the workspace shell.
      expect(readFileSync('src/styles/workspace.css', 'utf8')).toContain('--background: #ffffff;');
      expect(readFileSync('src/styles/workspace.css', 'utf8')).toContain('--background: #111113;');
      expect(readFileSync('src/styles/workspace.css', 'utf8')).toContain('--sidebar: #f7f7f8;');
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
