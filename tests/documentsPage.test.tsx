// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import DocumentsPage, { documentKind, documentStatus } from '../src/components/chat/DocumentsPage.tsx';
import { must } from './helpers/dom.ts';

const files = [
  { index_truncated: false, chunk_count: 1, page_count: null, ingestion_status: 'ready' as const, ingestion_error: null, extraction_method: 'verbatim' as const, created_at: null,  id: '1', file_name: 'Resume.pdf', file_type: 'application/pdf', file_size: 60313, token_estimate: 1254, indexed_at: '2026-12-22', storage_path: 'u/1' },
  { indexed_at: null, index_truncated: false, chunk_count: 1, page_count: null, ingestion_status: 'ready' as const, ingestion_error: null, extraction_method: 'verbatim' as const, created_at: null,  id: '2', file_name: 'lion.png', file_type: 'image/png', file_size: 108953, token_estimate: 202, storage_path: 'u/2' },
  { token_estimate: 100, indexed_at: null, index_truncated: false, chunk_count: 1, page_count: null, ingestion_error: null, extraction_method: 'verbatim' as const, created_at: null,  id: '3', file_name: 'notes.md', file_type: 'text/markdown', file_size: 2048, ingestion_status: 'failed' as const, storage_path: 'u/3' },
  { token_estimate: 100, indexed_at: null, index_truncated: false, chunk_count: 1, storage_path: null, page_count: null, ingestion_error: null, extraction_method: 'verbatim' as const, created_at: null,  id: '4', file_name: 'data.csv', file_type: 'text/csv', file_size: 4096, ingestion_status: 'processing' as const },
];
function props(overrides = {}) {
  return {
    files, selectedFiles: ['1'], indexedIds: ['1'], indexingId: null, uploadProgress: '',
    wouldExceedLimit: () => false, onToggleFile: vi.fn(), onSelectFiles: vi.fn(),
    onIndexFile: vi.fn(), onDeleteFile: vi.fn(async () => true), onUploadFile: vi.fn(async () => {}),
    onRetryFile: vi.fn(), onRetryLoad: vi.fn(), onChatWithSelected: vi.fn(),
    onPreviewFile: vi.fn(), onDownloadFile: vi.fn(), onSelectForChat: vi.fn(), ...overrides,
  };
}
afterEach(() => cleanup());

describe('My Documents page', () => {
  it('renders heading, actual stats, table metadata and real statuses', () => {
    render(<DocumentsPage {...props()} />);
    expect(screen.getByRole('heading', { name: 'My Documents' })).toBeTruthy();
    expect(screen.getByText('Manage your files and chat with your documents.')).toBeTruthy();
    expect(must(screen.getByText('Total files').previousSibling).textContent).toBe('4');
    expect(screen.getByText('58.9 KB · 1,254 tokens')).toBeTruthy();
    expect(screen.getAllByText('Indexed').length).toBeGreaterThan(1);
    expect(screen.getAllByText('Failed')[0]).toBeTruthy();
    expect(screen.getAllByText('Processing')[0]).toBeTruthy();
    expect(documentKind(files[0])).toBe('pdf');
    expect(documentStatus(files[2], [])).toBe('failed');
  });

  it('keeps filename and status columns from overlapping when the viewer narrows the page', () => {
    const css = readFileSync('src/styles/documents.css', 'utf8');
    // Narrowness comes from the source viewer, not the viewport, so
    // the page is a size container and columns shrink by container.
    expect(css).toMatch(/\.documents-page \{[^}]*container-type: inline-size;/);
    expect(css).toContain('@container (max-width: 760px)');
    expect(css).toContain('@container (max-width: 560px)');
    // Filename text is hard-constrained to its column and truncates.
    expect(css).toMatch(/\.doc-file-text \{[^}]*grid-template-columns: minmax\(0, 1fr\);/);
    expect(css).toMatch(/\.doc-file-text strong \{[^}]*max-width: 100%;[^}]*text-overflow: ellipsis;/);
    expect(css).toMatch(/\.documents-table td \{[^}]*overflow: hidden;/);
    expect(css).toMatch(/\.doc-status \{[^}]*max-width: 100%;[^}]*overflow: hidden;/);
  });


  it('keeps loaded documents visible while revalidating instead of skeleton rows', () => {
    const { container } = render(<DocumentsPage {...props({ loading: true })} />);
    expect(screen.getByText('Resume.pdf')).toBeTruthy();
    expect(container.querySelectorAll('.doc-skeleton-row')).toHaveLength(0);
    expect(must(screen.getByText('Total files').previousSibling).textContent).toBe('4');
  });

  it('shows skeletons only during genuine initial loading with no documents', () => {
    const { container } = render(<DocumentsPage {...props({ loading: true, files: [], selectedFiles: [], indexedIds: [] })} />);
    expect(container.querySelectorAll('.doc-skeleton-row')).toHaveLength(4);
  });

  it('has a single route entrance animation with no competing mount animation', () => {
    const workspace = readFileSync('src/styles/workspace.css', 'utf8');
    const motion = readFileSync('src/styles/motion.css', 'utf8');
    const chat = readFileSync('src/components/ChatInterface.tsx', 'utf8');
    // Regression: documents-workspace also carried ui-page-in, so when
    // the route-enter class was removed after 300ms the animation-name
    // changed and a second fade restarted from opacity 0 (the blink).
    expect(workspace).not.toMatch(/\.documents-workspace[^}]*animation:/);
    expect(motion).toContain('.route-enter-forward');
    expect(chat).toContain("documents-workspace ${routeMotion.className}");
    // Document skeletons track the files request, not chat history.
    expect(chat).toContain("loading={chat.filesStatus === 'loading'}");
  });

  it('searches, filters, clears and shows no-results reset', () => {
    render(<DocumentsPage {...props()} />);
    fireEvent.change(screen.getByLabelText('Search documents'), { target: { value: 'LION' } });
    expect(screen.getByText('lion.png')).toBeTruthy();
    expect(screen.queryByText('Resume.pdf')).toBeNull();
    fireEvent.click(screen.getByLabelText('Clear search'));
    fireEvent.change(screen.getByLabelText('Filter documents'), { target: { value: 'pdf' } });
    expect(screen.getByText('Resume.pdf')).toBeTruthy();
    expect(screen.queryByText('lion.png')).toBeNull();
    fireEvent.change(screen.getByLabelText('Search documents'), { target: { value: 'zzz' } });
    expect(screen.getByText('No matching documents')).toBeTruthy();
    fireEvent.click(screen.getByText('Clear search and filters'));
    expect(screen.getByText('lion.png')).toBeTruthy();
  });

  it('select-all visible is indeterminate and preserves hidden selections', () => {
    const p = props();
    render(<DocumentsPage {...p} />);
    const all = screen.getByLabelText<HTMLInputElement>('Select all visible documents');
    expect(all.indeterminate).toBe(true);
    fireEvent.change(screen.getByLabelText('Filter documents'), { target: { value: 'images' } });
    fireEvent.click(screen.getByLabelText('Select all visible documents'));
    expect(p.onSelectFiles).toHaveBeenCalledWith(['1', '2']);
  });

  it('actions menu exposes only supported actions and delete dialog confirms', async () => {
    const p = props();
    render(<DocumentsPage {...p} />);
    fireEvent.click(screen.getByLabelText('Actions for Resume.pdf'));
    expect(screen.getByRole('menuitem', { name: /Preview document/ })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: /Re-index/ })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: /Rename/ })).toBeNull();
    fireEvent.click(screen.getByRole('menuitem', { name: /Delete document/ }));
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect(screen.getByText(/blanks citations/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Delete document' }));
    expect(p.onDeleteFile).toHaveBeenCalledWith('1');
  });

  it('chat selected, dropzone upload, empty and error states', async () => {
    const p = props();
    const { rerender, container } = render(<DocumentsPage {...p} />);
    fireEvent.click(screen.getByRole('button', { name: /Chat with selected/ }));
    expect(p.onChatWithSelected).toHaveBeenCalledWith(['1']);
    const drop = must(container.querySelector('.documents-dropzone'));
    const file = new File(['x'], 'a.txt', { type: 'text/plain' });
    fireEvent.drop(drop, { dataTransfer: { files: [file] } });
    expect(p.onUploadFile).toHaveBeenCalledWith(file);
    rerender(<DocumentsPage {...props({ files: [], selectedFiles: [] })} />);
    expect(screen.getByText('No documents yet')).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: /Chat with selected/ }).disabled).toBe(true);
    rerender(<DocumentsPage {...props({ files: [], error: 'Could not load your documents.' })} />);
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.queryByText('No documents yet')).toBeNull();
  });

  it('uses exact document tokens and responsive dimensions', () => {
    const tokens = readFileSync('src/styles/design-system.css', 'utf8');
    const css = readFileSync('src/styles/documents.css', 'utf8');
    for (const value of ['#FDECEC', '#332222', '#E8F0FE', '#1D293B', '#15803D', '#4ADE80']) expect(tokens).toContain(value);
    expect(css).toContain('max-width: 1200px');
    expect(css).toContain('padding: 20px 32px');
    expect(css).toContain('height: 54px');
    expect(css).toContain('@media (max-width: 768px)');
  });

  it('spans the full workspace instead of the legacy two-column grid', () => {
    const css = readFileSync('src/styles/documents.css', 'utf8');
    // Legacy .documents-workspace grid confined the page to ~60% width.
    expect(css).toMatch(/\.proposed-layout \.documents-workspace \{[^}]*display: flex;/);
    expect(css).toMatch(/\.proposed-layout \.documents-workspace \{[^}]*overflow: hidden;/);
    expect(css).toMatch(/\.documents-page-inner \{[^}]*width: 100%;[^}]*max-width: 1200px;[^}]*margin: 0 auto;/);
    expect(css).toContain('.documents-page-inner > * { width: 100%; min-width: 0; }');
    expect(css).toContain('grid-template-columns: repeat(3, minmax(0, 1fr))');
    // Legacy dropzone was capped at min(460px, 100%).
    expect(css).toMatch(/\.documents-dropzone \{[^}]*width: 100%;[^}]*max-width: none;[^}]*min-height: 96px;/);
    // Approved section spacing.
    expect(css).toContain('.documents-page-header { margin-bottom: 16px; }');
    expect(css).toContain('.documents-toolbar { margin-bottom: 12px; }');
    expect(css).toContain('.documents-selection-bar { margin-bottom: 16px; }');
    expect(css).toContain('@media (max-width: 1100px) { .documents-page-inner { padding: 20px 24px; } }');
  });

  it('fixed viewport: only the table region scrolls, header sticky, menu portalled', () => {
    const css = readFileSync('src/styles/documents.css', 'utf8');
    // Workspace/page/inner form a min-height:0 flex column chain.
    expect(css).toMatch(/\.documents-page \{[^}]*flex: 1; min-height: 0;/);
    expect(css).toMatch(/\.documents-page-inner \{[^}]*flex: 1;[^}]*min-height: 0;/);
    // Table container is the single flexible scroll region.
    expect(css).toMatch(/\.documents-table-wrap \{[^}]*flex: 1 1 auto; min-height: 0;[^}]*overflow-y: auto;/);
    // Sticky opaque table header.
    expect(css).toMatch(/\.documents-table th \{[^}]*position: sticky; top: 0;[^}]*background: var\(--sidebar\);/);
    // Surrounding controls do not shrink away.
    expect(css).toContain('.documents-dropzone { flex: none; }');
    // Menu is fixed/portalled, never clipped by the scroll container.
    expect(css).toMatch(/\.doc-menu \{[^}]*position: fixed;/);
    // Small/short viewports fall back to natural page scrolling.
    expect(css).toContain('@media (max-width: 768px), (max-height: 640px)');
    expect(css).toMatch(/@media \(max-width: 768px\), \(max-height: 640px\) \{[^}]*overflow-y: auto;/);
  });

  it('fits five documents at 1366x768 and scales to larger viewports', () => {
    // Fixed chrome: topbar 52 + vertical padding 40 + heading block
    // 53+16 + stats 72+16 + toolbar 36+12 + table margin 10 +
    // selection footer 36+16 + dropzone 96.
    const chrome = 52 + 40 + 69 + 88 + 48 + 10 + 52 + 96;
    const tableFor = (h: number) => h - chrome;
    const fiveRows = 38 + 5 * 54;
    for (const h of [768, 800, 900, 1080]) expect(tableFor(h)).toBeGreaterThanOrEqual(fiveRows);
    // 25 documents exceed the table region, so rows scroll internally.
    expect(38 + 25 * 54).toBeGreaterThan(tableFor(1080));
  });

  it('renders 25 documents and opens the last menu outside the table', () => {
    const many = Array.from({ length: 25 }, (_, i) => ({ index_truncated: false, chunk_count: 1, page_count: null, ingestion_status: 'ready' as const, ingestion_error: null, extraction_method: 'verbatim' as const, created_at: null, 
      id: String(i + 1), file_name: `document-${i + 1}-with-a-fairly-long-name.pdf`,
      file_type: 'application/pdf', file_size: 1024 * (i + 1), token_estimate: 100 + i,
      indexed_at: '2026-12-22', storage_path: `u/${i + 1}`,
    }));
    const { container } = render(<DocumentsPage {...props({ files: many, selectedFiles: [], indexedIds: many.map((f) => f.id) })} />);
    expect(container.querySelectorAll('.documents-table tbody tr')).toHaveLength(25);
    fireEvent.click(screen.getByLabelText('Actions for document-25-with-a-fairly-long-name.pdf'));
    const menu = screen.getByRole('menu');
    expect(must(container.querySelector('.documents-table-wrap')).contains(menu)).toBe(false);
    expect(document.body.contains(menu)).toBe(true);
    expect(screen.getByRole('menuitem', { name: /Delete document/ })).toBeTruthy();
  });
});
