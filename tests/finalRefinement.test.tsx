// @vitest-environment jsdom
import { createRef } from 'react';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { domRect, must } from './helpers/dom.ts';

const authState = vi.hoisted(() => ({ session: null as { user: { id: string; email: string; user_metadata: { full_name: string } } } | null, pending: false }));

vi.mock('../src/supabaseClient.ts', () => ({
  default: {
    auth: {
      getSession: () => (authState.pending
        ? new Promise(() => {})
        : Promise.resolve({ data: { session: authState.session } })),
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
    ],
    loadChat: async () => ({
      messages: [
        { role: 'user' as const, content: 'When does it end?' },
        {
          role: 'assistant' as const,
          content: 'Lease answer [1].',
          citations: [{ similarity: 0.9, 
            citation: 1, documentId: 'f1', fileName: 'lease.pdf',
            chunkIndex: 0, content: 'Lease excerpt.',
          }],
        },
      ],
      selectedFiles: [],
    }),
    saveChat: async () => 'c1',
    createSignedDocumentUrl: async () => 'https://example.test/lease.pdf',
  },
  blankCitationsForDocument: <T,>(messages: T) => messages,
  fileTokenEstimate: () => 0,
}));

import App from '../src/App.tsx';
import Composer from '../src/components/chat/Composer.tsx';
import DocumentViewer from '../src/components/chat/DocumentViewer.tsx';

const workspaceCss = readFileSync('src/styles/workspace.css', 'utf8');
const sidebarCss = readFileSync('src/styles/sidebar.css', 'utf8');
const session = {
  user: {
    id: 'u1',
    email: 'dishank@example.com',
    user_metadata: { full_name: 'Dishank Aswal' },
  },
};
const originalRect = HTMLElement.prototype.getBoundingClientRect;
const pointer = (target: Element | Window, type: string, init: MouseEventInit) => fireEvent(
  target,
  new window.MouseEvent(type, { bubbles: true, cancelable: true, ...init })
);

beforeEach(() => {
  localStorage.clear();
  authState.session = session;
  authState.pending = false;
  window.scrollTo = vi.fn();
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  HTMLElement.prototype.getBoundingClientRect = originalRect;
  vi.restoreAllMocks();
});

describe('selector left anchor', () => {
  const files = [
    { file_size: 1024, indexed_at: null, index_truncated: false, chunk_count: 1, storage_path: null, page_count: null, ingestion_status: 'ready' as const, ingestion_error: null, extraction_method: 'verbatim' as const, created_at: null,  id: 'f1', file_name: 'Resume.pdf', file_type: 'application/pdf', token_estimate: 10 },
    { file_size: 1024, indexed_at: null, index_truncated: false, chunk_count: 1, storage_path: null, page_count: null, ingestion_status: 'ready' as const, ingestion_error: null, extraction_method: 'verbatim' as const, created_at: null,  id: 'f2', file_name: 'lion.png', file_type: 'image/png', token_estimate: 20 },
  ];
  let wrapLeft = 280;
  let wrapTop = 600;
  const mockRects = () => {
    HTMLElement.prototype.getBoundingClientRect = function rect() {
      if (this.classList?.contains('input-wrapper')) {
        return domRect(wrapLeft, wrapTop, 642, 128);
      }
      if (this.classList?.contains('documents-btn')) {
        return domRect(330, 686, 150, 32);
      }
      return originalRect.call(this);
    };
  };
  const renderComposer = () => render(
    <Composer ref={createRef()} input="" loading={false} failedQuestion=""
      onInput={vi.fn()} onSend={vi.fn()} onStop={vi.fn()} onRetry={vi.fn()}
      files={files} selectedFiles={['f1']} indexedIds={['f1']}
      wouldExceedLimit={() => false} onToggleFile={vi.fn()}
      onSelectFiles={vi.fn()} onUploadFile={vi.fn()} />
  );

  it('anchors to the composer without retaining obsolete viewport offsets', () => {
    wrapLeft = 280; wrapTop = 400;
    mockRects();
    const { container } = renderComposer();
    fireEvent.click(screen.getByRole('button', { name: /Documents, 1 of 2/ }));
    const panel = must(container.querySelector<HTMLElement>('#composer-documents-panel'));
    expect(panel.parentElement).toBe(container.querySelector('.input-wrapper'));
    expect(panel.style.left).toBe('');
    expect(panel.style.bottom).toBe('');
    expect(panel.style.maxHeight).toBe('374px');
    wrapTop = 364;
    fireEvent(window, new Event('resize'));
    expect(panel.style.maxHeight).toBe('338px');
    wrapTop = 400;
    fireEvent(window, new Event('resize'));
    expect(panel.style.maxHeight).toBe('374px');
    expect(container.querySelector('#composer-documents-panel')).toBe(panel);
    expect(workspaceCss).toContain('bottom: calc(100% + 10px)');
  });

  it('document list scrolls independently of the panel chrome', () => {
    expect(workspaceCss).toMatch(
      /\.document-selector \.sources-list \{\s*flex: 1 1 auto;\s*min-height: 0;\s*overflow-y: auto;/
    );
    expect(workspaceCss).toContain('overscroll-behavior: contain');
  });
});

describe('source viewer width', () => {
  it('restores persisted width, keyboard persists, drag commits on release', async () => {
    localStorage.setItem('docchat-viewer-width-pct', '45');
    window.history.replaceState(null, '', '/app/chat/c1');
    render(<App />);
    expect(await screen.findByText(/Lease answer/)).toBeTruthy();
    fireEvent.click(must(document.querySelector('.citation-chip')));
    const divider = await screen.findByRole('separator', { name: 'Resize source viewer' });
    expect(divider.getAttribute('aria-valuenow')).toBe('355');

    fireEvent.keyDown(divider, { key: 'ArrowLeft' });
    expect(divider.getAttribute('aria-valuenow')).toBe('371');
    expect(localStorage.getItem('docchat-viewer-width-px')).toBe('371');
    fireEvent.keyDown(divider, { key: 'ArrowRight', shiftKey: true });
    expect(divider.getAttribute('aria-valuenow')).toBe('331');
    expect(localStorage.getItem('docchat-viewer-width-px')).toBe('331');

    HTMLElement.prototype.getBoundingClientRect = function rect() {
      if (this.classList?.contains('chat-workspace')) {
        return domRect(0, 0, 1000, 768);
      }
      return originalRect.call(this);
    };
    const workspace = must(document.querySelector<HTMLElement>('.chat-workspace'));
    pointer(divider, 'pointerdown', { clientX: 580 });
    pointer(window, 'pointermove', { clientX: 500 });
    // CSS variable and aria update directly during the drag; the
    // committed/persisted width only changes on release.
    expect(workspace.style.getPropertyValue('--viewer-width')).toBe('500px');
    expect(divider.getAttribute('aria-valuenow')).toBe('500');
    expect(localStorage.getItem('docchat-viewer-width-px')).toBe('331');
    pointer(window, 'pointerup', {});
    expect(workspace.style.getPropertyValue('--viewer-width')).toBe('500px');
    expect(localStorage.getItem('docchat-viewer-width-px')).toBe('500');
  });

  it('preserves the preferred viewer width and mounted panel across rapid toggles', async () => {
    localStorage.setItem('docchat-viewer-width-px', '480');
    window.history.replaceState(null, '', '/app/chat/c1');
    render(<App />);
    expect(await screen.findByText(/Lease answer/)).toBeTruthy();
    fireEvent.click(must(document.querySelector('.citation-chip')));
    const divider = await screen.findByRole('separator', { name: 'Resize source viewer' });
    const workspace = must(document.querySelector<HTMLElement>('.chat-workspace'));
    const panel = must(workspace.querySelector<HTMLElement>('.document-viewer'));
    const history = must(document.querySelector('.sidebar-content'));
    for (let i = 0; i < 3; i += 1) {
      fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
      expect(workspace.style.getPropertyValue('--viewer-width')).toBe('480px');
      expect(workspace.querySelector('.document-viewer')).toBe(panel);
      expect(document.querySelector('.sidebar-content')).toBe(history);
      expect(history.getAttribute('aria-hidden')).toBe('true');
      fireEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }));
      expect(workspace.querySelector('.document-viewer')).toBe(panel);
      expect(document.querySelector('.sidebar-content')).toBe(history);
      expect(history.getAttribute('aria-hidden')).not.toBe('true');
    }
    pointer(divider, 'pointerdown', { clientX: 600 });
    pointer(window, 'pointerup', {});
    expect(localStorage.getItem('docchat-viewer-width-px')).toBe('480');
    expect(workspace.style.getPropertyValue('--viewer-width')).toBe('480px');
  });

  it('divider drag resizes on the My Documents route and Open PDF is not fixed at 34px', async () => {
    localStorage.setItem('docchat-viewer-width-pct', '44');
    window.history.replaceState(null, '', '/app/documents?document=f1');
    render(<App />);
    const divider = await screen.findByRole('separator', { name: 'Resize source viewer' });
    expect(divider.getAttribute('aria-valuenow')).toBe('347');
    HTMLElement.prototype.getBoundingClientRect = function rect() {
      if (this.classList?.contains('chat-workspace')) {
        return domRect(0, 0, 1000, 768);
      }
      return originalRect.call(this);
    };
    const workspace = must(document.querySelector<HTMLElement>('.chat-workspace'));
    pointer(divider, 'pointerdown', { clientX: 560 });
    pointer(window, 'pointermove', { clientX: 640 });
    expect(workspace.style.getPropertyValue('--viewer-width')).toBe('360px');
    expect(divider.getAttribute('aria-valuenow')).toBe('360');
    pointer(window, 'pointerup', {});
    expect(localStorage.getItem('docchat-viewer-width-px')).toBe('360');
    // Legacy 34px header-action width must be reset for Open PDF,
    // and the divider hit area must clear the panel edge.
    expect(workspaceCss).toMatch(
      /\.document-viewer-header-actions \.document-viewer-open \{\s*width: auto;\s*min-width: max-content;/
    );
    expect(workspaceCss).toMatch(
      /\.viewer-divider \{\s*position: relative;\s*z-index: 30;\s*flex: 0 0 12px;/
    );
  });

  it('pdf fit re-render is debounced and skipped while dragging', () => {
    const src = readFileSync('src/components/chat/DocumentViewer.tsx', 'utf8');
    expect(src).toContain('panelResizing');
    expect(src).toContain('ResizeObserver');
    expect(src).toContain('}, 120);');
    expect(src).toContain('pendingFitRef');
    // Excerpt height is not a PDF render dependency.
    expect(src).not.toMatch(/renderTick\][^\n]*excerptHeight/);
    expect(src).toMatch(/\[pdfState\.status, page, zoom, citedPage, citation\?\.content, renderTick\]/);
  });
});

describe('excerpt divider', () => {
  const file = { file_size: 1024, token_estimate: 100, indexed_at: null, index_truncated: false, chunk_count: 1, ingestion_status: 'ready' as const, ingestion_error: null, extraction_method: 'verbatim' as const, created_at: null,  id: 'f1', file_name: 'notes.md', file_type: 'text/markdown', storage_path: null, page_count: null };
  const citation = { documentId: 'f1', chunkIndex: 0, content: 'Rent is due monthly. '.repeat(20) };

  it('restores height, drag and keyboard resize, collapse keeps preference', () => {
    localStorage.setItem('docchat-excerpt-height', '200');
    const { container } = render(
      <DocumentViewer file={file} citation={citation} onClose={vi.fn()} />
    );
    const divider = screen.getByRole('separator', { name: 'Resize cited excerpt' });
    const scroll = must(container.querySelector<HTMLElement>('.document-viewer-excerpt-scroll'));
    expect(divider.getAttribute('aria-orientation')).toBe('horizontal');
    expect(divider.getAttribute('aria-valuemin')).toBe('72');
    expect(divider.getAttribute('aria-valuenow')).toBe('200');
    expect(scroll.style.height).toBe('200px');
    // Complete excerpt and copy control are preserved.
    expect(must(container.querySelector('.document-viewer-excerpt-body')).textContent)
      .toContain('Rent is due monthly.');
    expect(screen.getByRole('button', { name: 'Copy cited excerpt' })).toBeTruthy();

    fireEvent.keyDown(divider, { key: 'ArrowDown' });
    expect(divider.getAttribute('aria-valuenow')).toBe('216');
    expect(localStorage.getItem('docchat-excerpt-height')).toBe('216');
    fireEvent.keyDown(divider, { key: 'ArrowUp', shiftKey: true });
    expect(divider.getAttribute('aria-valuenow')).toBe('176');

    pointer(divider, 'pointerdown', { clientY: 100 });
    pointer(window, 'pointermove', { clientY: 140 });
    expect(scroll.style.height).toBe('216px');
    expect(localStorage.getItem('docchat-excerpt-height')).toBe('176');
    pointer(window, 'pointerup', {});
    expect(localStorage.getItem('docchat-excerpt-height')).toBe('216');

    const summary = must(container.querySelector('.document-viewer-excerpt summary'));
    fireEvent.click(summary);
    expect(must(container.querySelector<HTMLDetailsElement>('.document-viewer-excerpt')).open).toBe(false);
    expect(screen.queryByRole('separator', { name: 'Resize cited excerpt' })).toBeNull();
    fireEvent.click(summary);
    expect(must(container.querySelector<HTMLDetailsElement>('.document-viewer-excerpt')).open).toBe(true);
    expect(screen.getByRole('separator', { name: 'Resize cited excerpt' })
      .getAttribute('aria-valuenow')).toBe('216');
    expect(must(container.querySelector<HTMLElement>('.document-viewer-excerpt-scroll')).style.height)
      .toBe('216px');
  });

  it('excerpt surface is neutral and theme-aware in both themes', () => {
    const finalBlock = workspaceCss.slice(workspaceCss.indexOf('Final desktop refinement'));
    expect(finalBlock).toContain('background: var(--excerpt-surface)');
    expect(finalBlock).toContain('color: var(--foreground)');
    expect(finalBlock).toContain('background: var(--citation-bg)');
    expect(workspaceCss).not.toContain('background: #FFF1AB; color:');
    expect(workspaceCss).not.toContain('#202938');
    // Only the PDF page highlight keeps the yellow.
    expect(workspaceCss).toContain('.pdf-highlight { position: absolute; background: #FFF1AB;');
    expect(finalBlock).toMatch(/\.document-viewer-scroll \{[^}]*min-height: 180px;/);
    expect(finalBlock).toMatch(/\.document-viewer-excerpt-scroll \{[^}]*min-height: 72px;/);
  });
});

describe('open pdf and toolbar', () => {
  it('single-line icon action in header and error state, page nav resets scroll', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    const { container } = render(
      <DocumentViewer
        file={{ file_size: 1024, token_estimate: 100, indexed_at: null, index_truncated: false, chunk_count: 1, ingestion_status: 'ready' as const, ingestion_error: null, extraction_method: 'verbatim' as const, created_at: null, 
          id: 'f9', file_name: 'A very long research paper filename that should truncate.pdf',
          file_type: 'application/pdf', page_count: 12, storage_path: 'u1/paper.pdf',
        }}
        citation={{ documentId: 'f9', pageNumber: 3, content: 'Cited text.' }}
        onClose={vi.fn()}
      />
    );
    expect(await screen.findByText('Unable to load document preview')).toBeTruthy();
    const links = screen.getAllByRole('link', { name: 'Open document in new tab' });
    expect(links).toHaveLength(2);
    links.forEach((link) => {
      expect(link.className).toContain('document-viewer-open');
      expect(link.textContent).toContain('Open PDF');
      expect(link.querySelector('[data-icon="external-link"]')).toBeTruthy();
    });
    expect(screen.getByLabelText<HTMLInputElement>('Zoom level').value).toBe('fit');
    expect(screen.getByText('Fit width')).toBeTruthy();
    // Cited page is preserved on open; manual navigation resets scroll.
    expect(screen.getByLabelText<HTMLInputElement>('Page number').value).toBe('3');
    const stage = must(container.querySelector('.document-viewer-scroll'));
    stage.scrollTop = 120;
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(screen.getByLabelText<HTMLInputElement>('Page number').value).toBe('4');
    expect(stage.scrollTop).toBe(0);
  });

  it('nowrap action, truncating filename and readable fit-width CSS', () => {
    const finalBlock = workspaceCss.slice(workspaceCss.indexOf('Final desktop refinement'));
    expect(finalBlock).toMatch(/\.document-viewer-open,[^}]*white-space: nowrap;/s);
    expect(finalBlock).toMatch(/\.document-viewer-open,[^}]*display: inline-flex;/s);
    expect(finalBlock).toMatch(/\.document-viewer-titlewrap \{\s*flex: 1 1 auto;\s*min-width: 0;/);
    expect(finalBlock).toMatch(/\.document-viewer-header-actions \{\s*flex: none;/);
    expect(finalBlock).toContain('.pdf-zoom-select {\n  width: 92px;');
    expect(finalBlock).toMatch(/\.document-viewer-toolbar \{\s*flex: none;/);
  });

  it('header actions stay inside the panel and toolbar wraps as groups at narrow widths', () => {
    const containment = workspaceCss.slice(workspaceCss.indexOf('Source viewer header and toolbar containment'));
    // Filename is the only flexible header element.
    expect(containment).toMatch(/\.document-viewer-titlewrap \{[^}]*flex: 1 1 0;[^}]*min-width: 0;[^}]*overflow: hidden;/s);
    expect(containment).toMatch(/\.document-viewer-header-actions \{[^}]*flex: 0 0 auto;[^}]*margin-left: auto;/s);
    expect(containment).toMatch(/\.document-viewer-close \{[^}]*width: 32px;[^}]*height: 32px;[^}]*flex: none;/s);
    expect(containment).toMatch(/\.document-viewer-header \{[^}]*width: 100%;[^}]*min-width: 0;[^}]*box-sizing: border-box;/s);
    // Panel itself can never extend past the workspace edge.
    expect(containment).toContain('max-width: calc(100% - 5px);');
    expect(containment).toContain('container-type: inline-size;');
    // Toolbar groups wrap whole instead of clipping.
    expect(containment).toMatch(/\.document-viewer-toolbar \{[^}]*flex-wrap: wrap;/s);
    expect(containment).toMatch(/\.document-viewer-page,\s*\.fullscreen-chat\.proposed-layout \.pdf-zoom-controls \{[^}]*flex: none;/s);
    // Narrow-panel compaction via container queries.
    expect(containment).toContain('@container (max-width: 430px)');
    expect(containment).toContain('@container (max-width: 345px)');
  });
});

describe('loading skeleton and cursor', () => {
  it('refresh shows a sized shell skeleton with restored sidebar width', () => {
    authState.pending = true;
    localStorage.setItem('docchat-sidebar-width', '300');
    window.history.replaceState(null, '', '/app');
    const { container } = render(<App />);
    const skeleton = screen.getByRole('status', { name: 'Loading DocChat' });
    expect(skeleton.className).toContain('app-shell-skeleton');
    expect(skeleton.style.getPropertyValue('--skeleton-sidebar-width')).toBe('300px');
    expect(container.querySelector('.app-shell-skeleton-sidebar')).toBeTruthy();
    expect(container.querySelector('.app-shell-skeleton-main')).toBeTruthy();
    expect(container.querySelector('.app-shell-skeleton-composer')).toBeTruthy();
    expect(screen.queryByText('Loading...')).toBeNull();
  });

  it('skeleton, theme pre-paint, cursor and sidebar fade CSS', () => {
    const indexHtml = readFileSync('index.html', 'utf8');
    expect(indexHtml).toContain('/theme-init.js');
    expect(workspaceCss).toContain('.app-shell-skeleton-sidebar');
    expect(workspaceCss).toContain('background: var(--sidebar)');
    expect(workspaceCss).toContain('@media (prefers-reduced-motion: reduce)');
    expect(workspaceCss).toContain("fill='%232563EB'");
    expect(workspaceCss).toContain('cursor: col-resize');
    expect(workspaceCss).toContain('cursor: row-resize');
    expect(workspaceCss).toContain('cursor: col-resize !important');
    expect(workspaceCss).toContain('cursor: row-resize !important');
    expect(workspaceCss).toContain("input[type='search']");
    expect(sidebarCss).toContain('width var(--motion-panel)');
    expect(sidebarCss).toContain('transition: opacity var(--motion-fast) var(--ease-standard), visibility 0s var(--motion-fast)');
    expect(sidebarCss).toContain('.sidebar-label');
  });
});
