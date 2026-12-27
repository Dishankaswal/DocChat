// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { must } from './helpers/dom.ts';

const authState = vi.hoisted(() => ({ session: null as { user: { id: string; email: string; user_metadata: { full_name: string } } } | null }));

vi.mock('../src/supabaseClient.ts', () => ({
  default: {
    auth: {
      getSession: async () => ({ data: { session: authState.session } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
      signOut: vi.fn(async () => {}),
    },
  },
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
vi.mock('../src/data/docchatRepository.ts', () => ({
  docChatRepository: {
    fetchFiles: async () => [{ file_size: 1024, indexed_at: null, index_truncated: false, chunk_count: 1, ingestion_status: 'ready' as const, ingestion_error: null, extraction_method: 'verbatim' as const, created_at: null, 
      id: 'f1', file_name: 'lease.pdf', file_type: 'application/pdf',
      storage_path: null, page_count: null, token_estimate: 10,
    }],
    fetchChats: async () => [
      { id: 'c1', title: 'Lease questions', updated_at: new Date().toISOString() },
      { id: 'c2', title: 'Tax notes', updated_at: new Date().toISOString() },
    ],
    loadChat: async (id: string) => ({
      messages: [
        { role: 'user' as const, content: id === 'c2' ? 'Tax question?' : 'When does it end?' },
        {
          role: 'assistant' as const,
          content: id === 'c2' ? 'Tax answer.' : 'Lease answer [1].',
          citations: id === 'c2' ? [] : [{ similarity: 0.9, 
            citation: 1, documentId: 'f1', fileName: 'lease.pdf',
            chunkIndex: 0, content: 'Lease excerpt.',
          }],
        },
      ],
      selectedFiles: [],
    }),
    saveChat: async () => 'c1',
  },
  blankCitationsForDocument: <T,>(messages: T) => messages,
  fileTokenEstimate: () => 0,
}));

import App from '../src/App.tsx';
import MessageList from '../src/components/chat/MessageList.tsx';
import DocumentViewer from '../src/components/chat/DocumentViewer.tsx';
import { chunkText } from '../shared/rag.mjs';
import { restoreFlattenedMarkdown } from '../src/utils/safeMarkdown.tsx';
import { sanitizeCitations } from '../src/utils/citationPersistence.ts';

const session = {
  user: {
    id: 'u1',
    email: 'dishank@example.com',
    user_metadata: { full_name: 'Dishank Aswal' },
  },
};

beforeEach(() => {
  authState.session = session;
  window.scrollTo = vi.fn();
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(() => cleanup());

const sidebar = () => within(must(document.querySelector<HTMLElement>('[data-slot="sidebar"]')));

describe('persistent sidebar conversation history', () => {
  it('history survives documents, opens chats from there, back/forward and refresh', async () => {
    window.history.replaceState(null, '', '/app/chat/c1');
    const { unmount } = render(<App />);
    expect(await screen.findByText(/Lease answer/)).toBeTruthy();
    expect(sidebar().getByRole('button', { name: 'Lease questions' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'My documents' }));
    await waitFor(() => expect(window.location.pathname).toBe('/app/documents'));
    // All previous conversations remain visible on My Documents.
    expect(await sidebar().findByRole('button', { name: 'Lease questions' })).toBeTruthy();
    expect(sidebar().getByRole('button', { name: 'Tax notes' })).toBeTruthy();

    // Open a previous conversation directly from My Documents.
    fireEvent.click(sidebar().getByRole('button', { name: 'Tax notes' }));
    await waitFor(() => expect(window.location.pathname).toBe('/app/chat/c2'));
    expect(await screen.findByText('Tax answer.')).toBeTruthy();

    window.history.back();
    await waitFor(() => expect(window.location.pathname).toBe('/app/documents'));
    expect(await sidebar().findByRole('button', { name: 'Tax notes' })).toBeTruthy();
    window.history.forward();
    await waitFor(() => expect(window.location.pathname).toBe('/app/chat/c2'));
    expect(await screen.findByText('Tax answer.')).toBeTruthy();

    // Refresh on My Documents: history is still available.
    unmount();
    window.history.replaceState(null, '', '/app/documents');
    render(<App />);
    expect(await screen.findByRole('button', { name: 'My documents' })).toBeTruthy();
    expect(await sidebar().findByRole('button', { name: 'Lease questions' })).toBeTruthy();
    expect(sidebar().getByRole('button', { name: 'Tax notes' })).toBeTruthy();

    // History also present on Settings and Help.
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    await waitFor(() => expect(window.location.pathname).toBe('/app/settings'));
    expect(sidebar().getByRole('button', { name: 'Lease questions' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Help' }));
    await waitFor(() => expect(window.location.pathname).toBe('/app/help'));
    expect(sidebar().getByRole('button', { name: 'Tax notes' })).toBeTruthy();
  });

  it('collapse state stays consistent across routes and search input does not linger', async () => {
    window.history.replaceState(null, '', '/app');
    render(<App />);
    expect(await screen.findByRole('button', { name: 'My documents' })).toBeTruthy();
    expect(await sidebar().findByRole('button', { name: 'Lease questions' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Search chats' }));
    expect(screen.getByLabelText('Search chat history')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'My documents' }));
    await waitFor(() => expect(window.location.pathname).toBe('/app/documents'));
    expect(screen.queryByLabelText('Search chat history')).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Search chats' })).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    expect(must(document.querySelector<HTMLElement>('[data-slot="sidebar"]')).dataset.state).toBe('collapsed');
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    await waitFor(() => expect(window.location.pathname).toBe('/app/settings'));
    expect(must(document.querySelector<HTMLElement>('[data-slot="sidebar"]')).dataset.state).toBe('collapsed');
  });

  it('documents route does not add legacy documents-mode class', () => {
    expect(readFileSync('src/components/ChatInterface.tsx','utf8')).not.toContain('documents-mode');
  });
});

describe('consolidated citation presentation', () => {
  const citation = {
    citation: 1, documentId: 'f1', fileName: 'lease.pdf', chunkIndex: 1,
    pageNumber: 3, content: 'Rent is $450 per week.', similarity: 0.56,
  };

  it('hides plain Sources line, duplicate excerpt and relevance; one Sources section with chips', () => {
    const onOpenCitation = vi.fn();
    render(
      <MessageList
        messages={[{
          id: 'm1', role: 'assistant' as const,
          content: 'Rent is $450 per week [1].\n\nSources: [1]',
          citations: [citation],
        }]}
        loading={false} onSendPrompt={vi.fn()} onCopy={vi.fn()}
        onRegenerate={vi.fn()} onOpenCitation={onOpenCitation}
      />
    );
    expect(document.body.textContent).not.toContain('Sources: [1]');
    expect(document.body.textContent).not.toContain('Relevance');
    expect(document.body.textContent).not.toContain('56%');
    // Excerpt is not duplicated inside the conversation.
    expect(document.body.textContent).not.toContain('Rent is $450 per week. Rent');
    expect(screen.getByText(/Sources \(1\)/)).toBeTruthy();
    expect(document.querySelectorAll('.sources-section')).toHaveLength(1);
    expect(document.querySelector('.citation-item')).toBeNull();
    // Inline reference and chip both open the viewer.
    const inline = must(document.querySelector('.inline-citation-ref'));
    expect(inline).toBeTruthy();
    fireEvent.click(inline);
    expect(onOpenCitation).toHaveBeenCalledWith(expect.objectContaining({ citation: 1 }));
    fireEvent.click(must(document.querySelector('.citation-chip')));
    expect(onOpenCitation).toHaveBeenCalledTimes(2);
  });

  it('preserves legitimate bracketed code content', () => {
    render(
      <MessageList
        messages={[{
          id: 'm1', role: 'assistant' as const,
          content: 'Use `arr[1]` in code [1].',
          citations: [citation],
        }]}
        loading={false} onSendPrompt={vi.fn()} onCopy={vi.fn()}
        onRegenerate={vi.fn()} onOpenCitation={vi.fn()}
      />
    );
    expect(document.body.textContent).toContain('arr[1]');
    expect(document.querySelectorAll('.inline-citation-ref')).toHaveLength(1);
  });
});

describe('excerpt markdown and truncation', () => {
  it('chunking preserves Markdown line structure', () => {
    const chunks = chunkText('### Rent\n\n**Amount:** $450\n\n- Due weekly\n- Bond held');
    expect(chunks[0].content).toContain('### Rent\n\n**Amount:** $450');
    expect(chunks[0].content).toContain('- Due weekly\n- Bond held');
  });

  it('restores flattened legacy markdown headings without rewriting words', () => {
    const restored = restoreFlattenedMarkdown('### Rent **Amount:** $450 per week.');
    expect(restored).toBe('### Rent\n\n**Amount:** $450 per week.');
    expect(restoreFlattenedMarkdown('Plain text.')).toBe('Plain text.');
  });

  it('viewer renders excerpt markdown, not raw marks, in a neutral card', () => {
    render(
      <DocumentViewer
        file={{ file_size: 1024, token_estimate: 100, indexed_at: null, index_truncated: false, chunk_count: 1, ingestion_status: 'ready' as const, ingestion_error: null, extraction_method: 'verbatim' as const, created_at: null,  id: 'f1', file_name: 'notes.md', file_type: 'text/markdown', storage_path: null, page_count: null }}
        citation={{ documentId: 'f1', chunkIndex: 0, content: '### Rent\n\n**Amount:** $450\n\n- Due weekly' }}
        onClose={vi.fn()}
      />
    );
    const body = must(document.querySelector('.document-viewer-excerpt-body'));
    expect(must(body.querySelector('h3')).textContent).toBe('Rent');
    expect(must(body.querySelector('strong')).textContent).toBe('Amount:');
    expect(must(body.querySelector('li')).textContent).toBe('Due weekly');
    expect(body.textContent).not.toContain('###');
    expect(document.querySelector('mark')).toBeNull();
    expect(screen.getByText('Source preview')).toBeTruthy();
    expect(screen.getByText(/Cited excerpt · section 1/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Close document viewer' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copy cited excerpt' })).toBeTruthy();
  });

  it('long excerpts are capped at a boundary and flagged partial', () => {
    const long = `${'Sentence one is here. '.repeat(120)}Final words`;
    const [saved] = sanitizeCitations([{ documentId: 'doc-1', fileName: 'document.pdf', chunkIndex: 0, similarity: 0.9,  citation: 1, content: long }]);
    expect(saved.truncated).toBe(true);
    expect(saved.content.length).toBeLessThanOrEqual(2000);
    expect(saved.content.endsWith('.')).toBe(true);
    const [short] = sanitizeCitations([{ documentId: 'doc-1', fileName: 'document.pdf', chunkIndex: 0, similarity: 0.9,  citation: 1, content: 'Short.' }]);
    expect(short.truncated).toBeUndefined();
  });

  it('viewer labels partial excerpts and scrolls independently', () => {
    render(
      <DocumentViewer
        file={{ file_size: 1024, token_estimate: 100, indexed_at: null, index_truncated: false, chunk_count: 1, ingestion_status: 'ready' as const, ingestion_error: null, extraction_method: 'verbatim' as const, created_at: null,  id: 'f1', file_name: 'notes.md', file_type: 'text/markdown', storage_path: null, page_count: null }}
        citation={{ documentId: 'f1', chunkIndex: 0, content: 'Partial text.', truncated: true }}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByText(/partial excerpt/)).toBeTruthy();
    expect(document.querySelector('.document-viewer-scroll')).toBeTruthy();
    const workspace = readFileSync('src/styles/workspace.css', 'utf8');
    expect(workspace).toMatch(/\.document-viewer-scroll \{[^}]*overflow-y: auto;/);
    expect(workspace).toMatch(/\.document-viewer-excerpt \{[^}]*max-height: none;/);
  });
});

describe('resizable source viewer and palette', () => {
  it('divider is keyboard accessible and resizes the viewer', async () => {
    window.history.replaceState(null, '', '/app/chat/c1');
    render(<App />);
    expect(await screen.findByText(/Lease answer/)).toBeTruthy();
    fireEvent.click(must(document.querySelector('.citation-chip')));
    const divider = await screen.findByRole('separator', { name: 'Resize source viewer' });
    expect(screen.getByText('Source preview')).toBeTruthy();
    expect(divider.getAttribute('aria-valuenow')).toBe('320');
    fireEvent.keyDown(divider, { key: 'ArrowLeft' });
    expect(divider.getAttribute('aria-valuenow')).toBe('336');
    fireEvent.keyDown(divider, { key: 'ArrowRight' });
    expect(divider.getAttribute('aria-valuenow')).toBe('320');
    fireEvent.click(screen.getByRole('button', { name: 'Close document viewer' }));
    await waitFor(() => expect(screen.queryByText('Source preview')).toBeNull());
  });

  it('CSS defines split panel, divider, reduced motion and overlay', () => {
    const workspace = readFileSync('src/styles/workspace.css', 'utf8');
    expect(workspace).toContain('var(--viewer-width, 460px)');
    expect(workspace).toContain('.viewer-divider');
    expect(workspace).toContain('prefers-reduced-motion');
    expect(workspace).toContain('var(--motion-base)');
    const tokens = readFileSync('src/styles/design-system.css', 'utf8');
    expect(tokens).toContain('--viewer-background: #FAFAFA');
    expect(tokens).toContain('--viewer-background: #151515');
    expect(tokens).toContain('--excerpt-surface: #FFFFFF');
    expect(tokens).toContain('--excerpt-surface: #0D0D0D');
  });
});
