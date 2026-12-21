// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRef } from 'react';
import Composer from '../src/components/chat/Composer.jsx';
import Sidebar from '../src/components/chat/Sidebar.jsx';
import {
  DocumentsPanel,
  HelpPanel,
  SettingsPanel,
} from '../src/components/chat/AppPanels.jsx';

vi.mock('../src/supabaseClient.js', () => ({
  default: { auth: {}, from: vi.fn(), rpc: vi.fn() },
}));

afterEach(() => cleanup());

const file = {
  id: 'f1',
  file_name: 'lease.pdf',
  file_size: 2048,
  token_estimate: 120,
  page_count: 4,
  ingestion_status: 'ready',
};

function sidebarProps(overrides = {}) {
  return {
    open: true,
    chats: [{ id: 'c1', title: 'Lease questions', updated_at: '2026-12-21' }],
    currentChatId: 'c1',
    files: [file],
    selectedFiles: ['f1'],
    selectedTokens: 120,
    wouldExceedLimit: () => false,
    indexedIds: ['f1'],
    indexingId: null,
    uploadProgress: '',
    userDisplayName: 'Dishank Aswal',
    view: 'home',
    onNavigate: vi.fn(),
    onNewChat: vi.fn(),
    onLoadChat: vi.fn(),
    onDeleteChat: vi.fn(),
    onToggleFile: vi.fn(),
    onIndexFile: vi.fn(),
    onDeleteFile: vi.fn(),
    onUploadFile: vi.fn(),
    onRetryFile: vi.fn(),
    ...overrides,
  };
}

describe('signed in app shell', () => {
  it('shows app navigation, chats and documents without privacy or account actions', () => {
    const props = sidebarProps();
    render(<Sidebar {...props} />);

    for (const label of ['Home', 'Documents', 'Help', 'Settings']) {
      fireEvent.click(screen.getByRole('button', { name: new RegExp(label) }));
    }
    expect(props.onNavigate.mock.calls.map(([view]) => view)).toEqual([
      'home',
      'documents',
      'help',
      'settings',
    ]);
    expect(screen.getByText('Lease questions')).toBeTruthy();
    expect(screen.getByText('lease.pdf')).toBeTruthy();
    expect(screen.queryByText(/Privacy & how your documents/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Logout' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete account' })).toBeNull();
  });

  it('keeps document actions functional in the Documents view', () => {
    const onToggleFile = vi.fn();
    const onOpenChat = vi.fn();
    render(
      <DocumentsPanel
        files={[file]}
        selectedFiles={[]}
        indexedIds={[]}
        indexingId={null}
        uploadProgress=""
        wouldExceedLimit={() => false}
        onToggleFile={onToggleFile}
        onIndexFile={vi.fn()}
        onDeleteFile={vi.fn()}
        onUploadFile={vi.fn()}
        onRetryFile={vi.fn()}
        onOpenChat={onOpenChat}
      />
    );
    fireEvent.click(screen.getByLabelText('Select document lease.pdf'));
    fireEvent.click(screen.getByRole('button', { name: 'Chat with selected documents' }));
    expect(onToggleFile).toHaveBeenCalledWith('f1');
    expect(onOpenChat).toHaveBeenCalled();
  });

  it('puts logout and delete account in Settings and explains use in Help', () => {
    const onLogout = vi.fn();
    const { rerender } = render(
      <SettingsPanel
        userDisplayName="Dishank Aswal"
        theme="dark"
        onToggleTheme={vi.fn()}
        onLogout={onLogout}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Logout' }));
    expect(onLogout).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Delete account' })).toBeTruthy();

    rerender(<HelpPanel onOpenChat={vi.fn()} onOpenDocuments={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'Help' })).toBeTruthy();
    expect(screen.getByText(/Check the source/)).toBeTruthy();
  });

  it('uses a white main area, blue coast sidebar and hideable sidebar', () => {
    const css = readFileSync('src/index.css', 'utf8');
    expect(css).toContain("url('./assets/sidebar-coast.webp')");
    expect(css).toContain('.chat-main-area { background: #f3f5f7;');
    expect(css).toContain('.chat-sidebar.closed');
    expect(css).toContain('.message-author');
  });

  it('keeps the composer compact with a balanced stop button', () => {
    const css = readFileSync('src/index.css', 'utf8');
    expect(css).toContain('min-height: 52px;');
    expect(css).toContain('max-height: 128px;');
    expect(css).toContain('.input-wrapper .stop-btn { display: grid; place-items: center; }');
    expect(css).toContain('width: 11px;');

    const { container, rerender } = render(
      <Composer
        ref={createRef()}
        input="hello"
        loading
        failedQuestion=""
        onInput={vi.fn()}
        onSend={vi.fn()}
        onStop={vi.fn()}
        onRetry={vi.fn()}
      />
    );
    const stop = screen.getByRole('button', { name: 'Stop generating' });
    expect(stop.className).toContain('stop-btn');
    expect(container.querySelector('.stop-icon')).toBeTruthy();

    rerender(
      <Composer
        ref={createRef()}
        input=""
        loading={false}
        failedQuestion=""
        onInput={vi.fn()}
        onSend={vi.fn()}
        onStop={vi.fn()}
        onRetry={vi.fn()}
      />
    );
    expect(screen.getByLabelText('Ask a question about your documents').style.height).toBe('0px');
  });
});

describe('user display name', () => {
  it('prefers metadata names and falls back to a formatted email prefix', async () => {
    const { userDisplayName } = await import('../src/utils/userDisplayName.js');
    expect(userDisplayName({ email: 'x@example.com', user_metadata: { full_name: 'Dishank Aswal' } })).toBe('Dishank Aswal');
    expect(userDisplayName({ email: 'x@example.com', user_metadata: { first_name: 'Dishank', last_name: 'Aswal' } })).toBe('Dishank Aswal');
    expect(userDisplayName({ email: 'dishank.aswal2002@example.com' })).toBe('Dishank Aswal');
  });

  it('shows the name and initial in the sidebar and settings, not the email', () => {
    const { rerender } = render(<Sidebar {...sidebarProps()} />);
    expect(screen.getByText('Dishank Aswal')).toBeTruthy();
    expect(screen.queryByText(/@example\.com/)).toBeNull();
    expect(document.querySelector('.sidebar-avatar').textContent).toBe('D');
    rerender(<SettingsPanel userDisplayName="Dishank Aswal" theme="light" onToggleTheme={vi.fn()} onLogout={vi.fn()} />);
    expect(screen.getByText('Dishank Aswal')).toBeTruthy();
    expect(screen.queryByText(/@example\.com/)).toBeNull();
  });
});
