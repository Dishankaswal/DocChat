// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRef } from 'react';
import Composer from '../src/components/chat/Composer.tsx';
import Sidebar from '../src/components/chat/Sidebar.tsx';
import {
  DocumentsPanel,
  FilesColumn,
  NewChatPanel,
} from '../src/components/chat/AppPanels.tsx';
import SettingsPage from '../src/components/chat/SettingsPage.tsx';
import HelpCentre from '../src/components/chat/HelpCentre.tsx';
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

afterEach(() => cleanup());

const file = { file_type: 'application/pdf', indexed_at: null, index_truncated: false, chunk_count: 1, storage_path: null, ingestion_error: null, extraction_method: 'verbatim' as const, created_at: null, 
  id: 'f1',
  file_name: 'lease.pdf',
  file_size: 2048,
  token_estimate: 120,
  page_count: 4,
  ingestion_status: 'ready' as const,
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
    view: 'home' as const,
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

    for (const label of ['My documents', 'Help', 'Settings']) {
      fireEvent.click(screen.getByRole('button', { name: new RegExp(label) }));
    }
    expect(props.onNavigate.mock.calls.map(([view]) => view)).toEqual([
      'documents',
      'help',
      'settings',
    ]);
    expect(screen.getByText('Lease questions')).toBeTruthy();
    expect(screen.queryByLabelText('Select document lease.pdf')).toBeNull(); // chip remains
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

  it('puts sign out and delete account in Settings tabs and explains use in Help', () => {
    const onLogout = vi.fn();
    const { rerender } = render(
      <SettingsPage
        userDisplayName="Dishank Aswal"
        username="dishankaswal"
        onSignOut={onLogout}
        deleteAccount={vi.fn()}
      />
    );
    expect(screen.getByText('Appearance')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /Account/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(onLogout).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('tab', { name: /Data & privacy/ }));
    expect(screen.getByRole('button', { name: 'Delete account' })).toBeTruthy();

    rerender(<HelpCentre />);
    expect(screen.getByRole('heading', { name: 'How can we help?' })).toBeTruthy();
    expect(screen.getByText(/Citations & sources/)).toBeTruthy();
  });

  it('uses the proposed flat workspace with exact theme tokens', () => {
    const css = readFileSync('src/styles/workspace.css', 'utf8');
    const tokens = readFileSync('src/styles/design-system.css', 'utf8');
    const sidebarCss = readFileSync('src/styles/sidebar.css', 'utf8');
    expect(css).toContain('.fullscreen-chat.proposed-layout');
    expect(css).toContain('max-width: 800px');
    expect(css).toContain('border-radius: 16px');
    expect(css).toContain('background: var(--user-bubble)');
    expect(css).not.toContain('linear-gradient');
    expect(sidebarCss).toContain('width: var(--ds-sidebar-width)');
    expect(tokens).toContain('--ds-sidebar-width: 236px');
    expect(tokens).toContain('--ds-sidebar-collapsed-width: 58px');
    expect(tokens).toContain('--background: #FFFFFF');
    expect(tokens).toContain('--background: #0D0D0D');
    expect(tokens).toContain('--composer: #F7F7F8');
    expect(tokens).toContain('--composer: #1C1C1C');
    expect(readFileSync('index.html', 'utf8')).toContain('theme-init');
  });
  it('files column searches, lists and shows storage usage', () => {
    const onOpenFile = vi.fn();
    const props = {
      files: [file, { ...file, id: 'f2', file_name: 'paper.pdf' }],
      selectedFiles: ['f1'], selectedTokens: 120, indexedIds: ['f1'], indexingId: null,
      uploadProgress: '', wouldExceedLimit: () => false, onToggleFile: vi.fn(),
      onIndexFile: vi.fn(), onDeleteFile: vi.fn(), onUploadFile: vi.fn(),
      onRetryFile: vi.fn(), onOpenFile,
    };
    render(<FilesColumn {...props} />);
    expect(screen.getByRole('heading', { name: 'Files' })).toBeTruthy();
    expect(screen.getByText('lease.pdf')).toBeTruthy();
    expect(screen.getByText(/Storage used/)).toBeTruthy();
    expect(screen.getByText(/2 files/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Search files'), { target: { value: 'paper' } });
    expect(screen.queryByLabelText('Select document lease.pdf')).toBeNull(); // chip remains
    expect(screen.getByText('paper.pdf')).toBeTruthy();
    fireEvent.click(screen.getByText('paper.pdf'));
    expect(onOpenFile).toHaveBeenCalledWith(expect.objectContaining({ id: 'f2' }));
  });

  it('files column empty state offers upload', () => {
    render(
      <FilesColumn
        files={[]} selectedFiles={[]} selectedTokens={0} indexedIds={[]} indexingId={null}
        uploadProgress="" wouldExceedLimit={() => false} onToggleFile={vi.fn()}
        onIndexFile={vi.fn()} onDeleteFile={vi.fn()} onUploadFile={vi.fn()} onRetryFile={vi.fn()}
      />
    );
    expect(screen.getByText('No files yet')).toBeTruthy();
    expect(screen.getByText(/Upload a file/)).toBeTruthy();
    expect(screen.getByText(/0 files/)).toBeTruthy();
  });

  it('composer has sources popover, attach and balanced stop button, no model selector', () => {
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
    expect(screen.getByLabelText('Ask a question about your documents').style.height).toBe('42px');
    expect(screen.getByRole('button', { name: /Documents, 0 of 0/ })).toBeTruthy();
    expect(screen.getByText('Attach')).toBeTruthy();
    expect(screen.getByPlaceholderText('How can DocChat help you?')).toBeTruthy();
    expect(screen.getByText(/review critical information using the cited sources/)).toBeTruthy();
    expect(screen.queryByText(/model|agent/i)).toBeNull();
  });
  it('sources popover searches and selects documents', () => {
    const onToggleFile = vi.fn();
    render(
      <Composer
        ref={createRef()} input="" loading={false} failedQuestion=""
        onInput={vi.fn()} onSend={vi.fn()} onStop={vi.fn()} onRetry={vi.fn()}
        files={[file, { ...file, id: 'f2', file_name: 'paper.pdf' }]}
        selectedFiles={['f1']} wouldExceedLimit={() => false}
        onToggleFile={onToggleFile} onUploadFile={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /Documents, 1 of 2/ }));
    expect(screen.getByRole('dialog', { name: 'Select documents' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Search documents'), { target: { value: 'paper' } });
    expect(screen.queryByLabelText('Select document lease.pdf')).toBeNull(); // chip remains
    fireEvent.click(screen.getByLabelText('Select document paper.pdf'));
    expect(onToggleFile).toHaveBeenCalledWith('f2');
    expect(screen.getByText('Select all visible')).toBeTruthy();
  });

  it('sidebar search opens a dialog and does not filter history', () => {
    const onCollapse = vi.fn();
    render(<Sidebar {...sidebarProps({
      onCollapse,
      chats: [
        { id: 'c1', title: 'Lease questions', updated_at: '2026-12-21' },
        { id: 'c2', title: 'Paper summary', updated_at: '2026-12-21' },
      ],
    })} />);
    expect(screen.getByText('Personal workspace')).toBeTruthy();
    expect(screen.getByText('My documents')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Search chats' }));
    const dialog = screen.getByRole('dialog', { name: 'Search chats' });
    fireEvent.change(within(dialog).getByLabelText('Search chat history'), { target: { value: 'paper' } });
    expect(within(dialog).queryByText('Lease questions')).toBeNull();
    expect(within(dialog).getByText('Paper summary')).toBeTruthy();
    // Sidebar history stays complete behind the dialog.
    expect(within(must(document.querySelector<HTMLElement>('[data-slot="sidebar"]'))).getByText('Lease questions')).toBeTruthy();
    // Collapse toggle lives in the workspace topbar, not the sidebar.
    expect(screen.queryByRole('button', { name: 'Collapse sidebar' })).toBeNull();
  });
});

describe('user display name', () => {
  it('prefers metadata names and falls back to a formatted email prefix', async () => {
    const { userDisplayName } = await import('../src/utils/userDisplayName.ts');
    expect(userDisplayName({ email: 'x@example.com', user_metadata: { full_name: 'Dishank Aswal' } })).toBe('Dishank Aswal');
    expect(userDisplayName({ email: 'x@example.com', user_metadata: { first_name: 'Dishank', last_name: 'Aswal' } })).toBe('Dishank Aswal');
    expect(userDisplayName({ email: 'dishank.aswal2002@example.com' })).toBe('Dishank Aswal');
  });

  it('shows the name and initial in the sidebar and settings, not the email', () => {
    const { rerender } = render(<Sidebar {...sidebarProps()} />);
    expect(screen.getByText('Dishank Aswal')).toBeTruthy();
    expect(screen.queryByText(/@example\.com/)).toBeNull();
    expect(must(document.querySelector('.sidebar-avatar')).textContent).toBe('DA');
    rerender(<SettingsPage userDisplayName="Dishank Aswal" username="dishankaswal" onSignOut={vi.fn()} deleteAccount={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Account/ }));
    expect(screen.getByText('Dishank Aswal')).toBeTruthy();
    expect(screen.queryByText(/@example\.com/)).toBeNull();
  });
});

describe('document viewer', () => {
  it('opens cited PDF via signed url with page, zoom and highlighted excerpt', async () => {
    const repo = await import('../src/data/docchatRepository.ts');
    const spy = vi.spyOn(repo.docChatRepository, 'createSignedDocumentUrl')
      .mockResolvedValue('https://example.test/signed/paper.pdf?token=<redacted>');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    const { default: DocumentViewer } = await import('../src/components/chat/DocumentViewer.tsx');
    const onClose = vi.fn();
    render(
      <DocumentViewer
        file={{ file_size: 1024, token_estimate: 100, indexed_at: null, index_truncated: false, chunk_count: 1, ingestion_status: 'ready' as const, ingestion_error: null, extraction_method: 'verbatim' as const, created_at: null,  id: 'f9', file_name: 'Research paper.pdf', file_type: 'application/pdf', page_count: 12, storage_path: 'u1/paper.pdf' }}
        citation={{ documentId: 'f9', fileName: 'Research paper.pdf', pageNumber: 3, content: 'Retrieval augmented generation combines search with generation.' }}
        onClose={onClose}
      />
    );
    expect(screen.getByText('Research paper.pdf')).toBeTruthy();
    expect(screen.getByText(/Cited excerpt/)).toBeTruthy();
    expect(must(document.querySelector('.document-viewer-excerpt-body')).textContent).toContain('Retrieval augmented');
    expect(spy).toHaveBeenCalledWith('u1/paper.pdf');
    // No framed embed (CSP blocks it); PDF.js canvas + error fallback.
    expect(document.querySelector('iframe')).toBeNull();
    expect(await screen.findByText('Unable to load document preview')).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>('Page number').value).toBe('3');
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(screen.getByLabelText<HTMLInputElement>('Page number').value).toBe('4');
    fireEvent.change(screen.getByLabelText('Zoom level'), { target: { value: '150' } });
    expect(screen.getByLabelText<HTMLInputElement>('Zoom level').value).toBe('150');
    expect(screen.getAllByRole('link', { name: 'Open document in new tab' })).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Close document viewer' }));
    expect(onClose).toHaveBeenCalled();
    spy.mockRestore(); fetchSpy.mockRestore();
  });

  it('shows excerpt only when original is not stored', async () => {
    const { default: DocumentViewer } = await import('../src/components/chat/DocumentViewer.tsx');
    render(
      <DocumentViewer
        file={{ file_type: 'application/pdf', file_size: 1024, token_estimate: 100, indexed_at: null, index_truncated: false, chunk_count: 1, ingestion_status: 'ready' as const, ingestion_error: null, extraction_method: 'verbatim' as const, created_at: null,  id: 'f2', file_name: 'notes.txt', page_count: null, storage_path: null }}
        citation={{ documentId: 'f2', content: 'Important note.' }}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByText(/original file is not stored/)).toBeTruthy();
    expect(must(document.querySelector('.document-viewer-excerpt-body')).textContent).toContain('Important note');
  });

  it('citation chip opens the viewer callback', async () => {
    const { default: MessageList } = await import('../src/components/chat/MessageList.tsx');
    const onOpenCitation = vi.fn();
    render(
      <MessageList
        messages={[{ role: 'assistant' as const, content: 'Answer [1]', citations: [{ similarity: 0.9,  citation: 1, documentId: 'f9', fileName: 'Research paper.pdf', pageNumber: 3, chunkIndex: 2, content: 'Excerpt' }] }]}
        loading={false} copiedIndex={undefined} onSendPrompt={vi.fn()} onCopy={vi.fn()}
        onRegenerate={vi.fn()} onOpenCitation={onOpenCitation}
      />
    );
    fireEvent.click(must(document.querySelector('.citation-chip')));
    expect(onOpenCitation).toHaveBeenCalledWith(expect.objectContaining({ documentId: 'f9', pageNumber: 3 }));
  });
});

describe('documents section', () => {
  const panelProps = (overrides = {}) => ({
    files: [], selectedFiles: [], indexedIds: [], indexingId: null, uploadProgress: '',
    wouldExceedLimit: () => false, onToggleFile: vi.fn(), onIndexFile: vi.fn(),
    onDeleteFile: vi.fn(), onUploadFile: vi.fn(), onRetryFile: vi.fn(), onOpenChat: vi.fn(),
    ...overrides,
  });

  it('shows the white card empty state and uploads dropped files', () => {
    const props = panelProps();
    const { container } = render(<DocumentsPanel {...props} />);
    expect(screen.getByRole('heading', { name: 'Documents' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Add your first document' })).toBeTruthy();
    expect(screen.getByText('PDF')).toBeTruthy();
    expect(screen.getByText(/Or drag and drop a file here/)).toBeTruthy();
    const dropped = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    fireEvent.drop(must(container.querySelector('.documents-card')), {
      dataTransfer: { files: [dropped] },
    });
    expect(props.onUploadFile).toHaveBeenCalledWith(dropped);
  });

  it('lists document cards in the white panel when files exist', () => {
    render(<DocumentsPanel {...panelProps({ files: [file] })} />);
    expect(screen.getByText('lease.pdf')).toBeTruthy();
    expect(screen.queryByText('Add your first document')).toBeNull();
    expect(screen.getByRole('button', { name: 'Chat with selected documents' })).toBeTruthy();
  });

  it('glass new chat panel sends prompts and typed questions', () => {
    const onSendPrompt = vi.fn();
    render(<NewChatPanel hasDocuments={false} loading={false} onSendPrompt={onSendPrompt} onOpenChat={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'New chat' })).toBeTruthy();
    expect(screen.getByText('Ready when you are.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /What is this document about/ }));
    expect(onSendPrompt).toHaveBeenCalledWith('What is this document about?');
    fireEvent.change(screen.getByLabelText('Ask about your documents'), { target: { value: 'When does it end?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send question' }));
    expect(onSendPrompt).toHaveBeenCalledWith('When does it end?');
  });

  it('uses ocean backdrop with glass sidebar and white documents card', () => {
    const css = readFileSync('src/index.css', 'utf8');
    expect(css).toContain('.fullscreen-chat.documents-mode');
    expect(css).toContain('.documents-mode .chat-sidebar');
    expect(css).toContain('.documents-card {');
    expect(css).toContain('.documents-chat-panel {');
    expect(css).toContain('@media (max-width: 860px)');
  });
});
