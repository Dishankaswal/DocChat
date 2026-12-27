// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import Sidebar from '../src/components/chat/Sidebar.tsx';
import MessageList from '../src/components/chat/MessageList.tsx';
import { must } from './helpers/dom.ts';

vi.mock('../src/supabaseClient.ts', () => ({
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
    const dialog = screen.getByRole('dialog', { name: 'Search chats' });
    expect(within(dialog).getByLabelText('Search chat history')).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText('Search chat history'), { target: { value: 'lease' } });
    expect(within(dialog).getByText('Lease overview')).toBeTruthy();
    expect(within(dialog).queryByText('Important dates')).toBeNull();
    // The sidebar history itself is never filtered by search.
    expect(container.querySelector('.sidebar-chat-search')).toBeNull();
    expect(within(must(container.querySelector<HTMLElement>('[data-slot="sidebar"]'))).getByText('Important dates')).toBeTruthy();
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
        messages={[]} loading={false} copiedIndex={undefined}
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
    expect(sidebar).toContain('width var(--motion-slow)');
    expect(sidebar).toMatch(/sidebar-new-chat-btn \{[^}]*background: var\(--primary\)/s);
    expect(sidebar).toMatch(/sidebar-chat-item\.active \{[^}]*background: var\(--accent-tint\)/s);
    expect(workspace).toMatch(/suggestion-card:hover:not\(:disabled\) \{[^}]*color: var\(--foreground\)/s);
    expect(workspace).toContain('@media (prefers-reduced-motion: reduce)');
    // No signature cursor or fluid effects in the authenticated workspace.
    expect(sidebar).not.toContain('lp-fluid');
    expect(workspace).not.toContain('lp-fluid');
  });

  it('persists desktop sidebar state without affecting mobile default', () => {
    const shell = readFileSync('src/components/ChatInterface.tsx', 'utf8');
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
            messages={[]} loading={false} copiedIndex={undefined}
            onSendPrompt={vi.fn()} onCopy={vi.fn()} onRegenerate={vi.fn()}
            onOpenCitation={vi.fn()}
          />
        </div>
      );
      const cs = (sel: string) => window.getComputedStyle(must(container.querySelector(sel)));
      expect(cs('.minimalist-sidebar').width).toBe('var(--sidebar-expanded-width, 236px)');
      expect(cs('.sidebar-nav-item').height).toBe('36px');
      // 13px at the 236px default, scaling to +10% at 360px.
      expect(cs('.sidebar-nav-item').fontSize).toBe('calc(13px * var(--sidebar-type-scale, 1))');
      expect(cs('.sidebar-new-chat-btn').height).toBe('38px');
      expect(cs('.sidebar-chat-item').height).toBe('34px');
      expect(cs('.sidebar-chat-main').fontSize).toBe('calc(12px * var(--sidebar-type-scale, 1))');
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
      // Final fidelity consolidation: exact sidebar/composer specs.
      expect(cs('.minimalist-sidebar').width).toBe('var(--sidebar-expanded-width, 236px)');
      expect(cs('.minimalist-sidebar').paddingTop).toBe('14px');
      expect(cs('.minimalist-sidebar').paddingLeft).toBe('11px');
      expect(cs('.sidebar-brand-icon').width).toBe('31px');
      expect(cs('.sidebar-new-chat-btn').height).toBe('38px');
      expect(cs('.sidebar-chat-item').height).toBe('34px');
      expect(cs('.sidebar-chat-icon').width).toBe('calc(14px * var(--sidebar-type-scale, 1))');
      expect(cs('.sidebar-chat-icon').opacity).toBe('1');
      expect(cs('.sidebar-chat-icon').visibility).toBe('visible');
      expect(cs('.suggestion-icon').width).toBe('28px');
      expect(cs('.suggestion-icon').height).toBe('28px');
      expect(cs('.suggestion-icon').opacity).toBe('1');
      expect(cs('.chat-input-area').maxWidth).toBe('690px');
      expect(cs('.chat-input-area').paddingLeft).toBe('24px');
      expect(cs('.chat-input-area').paddingBottom).toBe('12px');
      const sidebarCss = readFileSync('src/styles/sidebar.css', 'utf8');
      expect(sidebarCss).toMatch(
        /\.sidebar-new-chat-btn \{[^}]*background: #2563eb;[^}]*color: #ffffff;/s
      );
      const workspaceCss = readFileSync('src/styles/workspace.css', 'utf8');
      for (const token of [
        '--background: #ffffff;', '--sidebar: #f7f7f8;',
        '--composer: #fafafa;', '--border: #e5e7eb;',
        '--background: #111113;', '--sidebar: #18181b;',
        '--composer: #1a1a1e;', '--border: #303036;',
      ]) expect(workspaceCss).toContain(token);
    } finally {
      style.remove();
    }
    // Collapsed rail width token.
    const tokens = readFileSync('src/styles/design-system.css', 'utf8');
    expect(tokens).toContain('--ds-sidebar-width: 236px');
    expect(tokens).toContain('--ds-sidebar-collapsed-width: 58px');
  });

  it('suggestion cards: approved hover/focus/active in both themes, all prompts run', () => {
    const workspace = readFileSync('src/styles/workspace.css', 'utf8');
    // Exact approved tint per theme, scoped to the workspace shell.
    expect(workspace).toContain('--accent-tint: #edf4ff;');
    expect(workspace).toContain('--accent-tint: #1e2d48;');
    expect(workspace).toContain('--foreground: #191a1d;');
    expect(workspace).toContain('--foreground: #f4f4f5;');
    // Shell-qualified state rule outranks legacy .sample-prompt-btn
    // hover rules in index.css; readable foreground, never white.
    const stateRule = must(workspace.match(
      /\.fullscreen-chat\.proposed-layout \.suggestion-card:hover:not\(:disabled\),\s*\.fullscreen-chat\.proposed-layout \.suggestion-card:focus-visible:not\(:disabled\),\s*\.fullscreen-chat\.proposed-layout \.suggestion-card:active:not\(:disabled\) \{([^}]*)\}/
    ));
    expect(stateRule).toBeTruthy();
    expect(stateRule[1]).toContain('background: var(--accent-tint);');
    expect(stateRule[1]).toContain(
      'border-color: color-mix(in srgb, var(--link) 40%, var(--border));'
    );
    expect(stateRule[1]).toContain('color: var(--foreground);');
    expect(stateRule[1]).not.toMatch(/#fff|white/i);
    // 160ms background/border transition, reduced-motion guard.
    expect(workspace).toMatch(
      /\.fullscreen-chat\.proposed-layout \.suggestion-card \{[^}]*transition: background-color var\(--motion-base\) var\(--ease-standard\), border-color var\(--motion-base\) var\(--ease-standard\);/s
    );
    expect(workspace).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{\s*\.fullscreen-chat\.proposed-layout \.suggestion-card \{ transition: none; \}/
    );
    // Label, blue icon and visible arrow are pinned explicitly.
    expect(workspace).toMatch(
      /\.suggestion-card \.suggestion-label \{\s*color: var\(--foreground\);/
    );
    expect(workspace).toMatch(
      /\.suggestion-card \.suggestion-icon svg \{ color: var\(--link\); \}/
    );
    expect(workspace).toMatch(
      /\.suggestion-card \.suggestion-arrow \{[^}]*opacity: 1;[^}]*visibility: visible;/s
    );

    // Computed cascade with the real stylesheets, both themes:
    // base card geometry/transition and child visibility hold.
    const style = document.createElement('style');
    style.textContent = [
      readFileSync('src/styles/design-system.css', 'utf8'),
      readFileSync('src/index.css', 'utf8'),
      readFileSync('src/styles/workspace.css', 'utf8'),
    ].join('\n');
    document.head.appendChild(style);
    try {
      for (const theme of ['light', 'dark']) {
        document.documentElement.dataset.theme = theme;
        const onSendPrompt = vi.fn();
        const { container, unmount } = render(
          <div className="fullscreen-chat anything-layout proposed-layout">
            <MessageList
              messages={[]} loading={false} copiedIndex={undefined}
              onSendPrompt={onSendPrompt} onCopy={vi.fn()} onRegenerate={vi.fn()}
              onOpenCitation={vi.fn()}
            />
          </div>
        );
        const cards = container.querySelectorAll<HTMLElement>('.suggestion-card');
        expect(cards).toHaveLength(3);
        cards.forEach((card) => {
          const cs = window.getComputedStyle(card);
          expect(cs.transition).toContain('var(--motion-base)');
          expect(cs.borderRadius).toBe('10px');
          const arrow = window.getComputedStyle(must(card.querySelector('.suggestion-arrow')));
          expect(arrow.opacity).toBe('1');
          expect(arrow.visibility).toBe('visible');
          card.focus();
          expect(document.activeElement).toBe(card);
        });
        ['Summarise my documents', 'Find important deadlines', 'Extract key information']
          .forEach((prompt) => {
            fireEvent.click(screen.getByRole('button', { name: prompt }));
            expect(onSendPrompt).toHaveBeenCalledWith(prompt);
          });
        expect(onSendPrompt).toHaveBeenCalledTimes(3);
        unmount();
      }
    } finally {
      style.remove();
      document.documentElement.dataset.theme = 'light';
    }
  });
});
