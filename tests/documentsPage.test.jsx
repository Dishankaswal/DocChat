// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import DocumentsPage, { documentKind, documentStatus } from '../src/components/chat/DocumentsPage.jsx';

const files = [
  { id: '1', file_name: 'Resume.pdf', file_type: 'application/pdf', file_size: 60313, token_estimate: 1254, indexed_at: '2026-12-22', storage_path: 'u/1' },
  { id: '2', file_name: 'lion.png', file_type: 'image/png', file_size: 108953, token_estimate: 202, storage_path: 'u/2' },
  { id: '3', file_name: 'notes.md', file_type: 'text/markdown', file_size: 2048, ingestion_status: 'failed', storage_path: 'u/3' },
  { id: '4', file_name: 'data.csv', file_type: 'text/csv', file_size: 4096, ingestion_status: 'processing' },
];
function props(overrides = {}) {
  return {
    files, selectedFiles: ['1'], indexedIds: ['1'], indexingId: null, uploadProgress: '',
    wouldExceedLimit: () => false, onToggleFile: vi.fn(), onSelectFiles: vi.fn(),
    onIndexFile: vi.fn(), onDeleteFile: vi.fn(async () => true), onUploadFile: vi.fn(async () => {}),
    onRetryFile: vi.fn(), onRetryLoad: vi.fn(), onChatWithSelected: vi.fn(),
    onPreviewFile: vi.fn(), onDownloadFile: vi.fn(), onAddToKnowledge: vi.fn(), ...overrides,
  };
}
afterEach(() => cleanup());

describe('My Documents page', () => {
  it('renders heading, actual stats, table metadata and real statuses', () => {
    render(<DocumentsPage {...props()} />);
    expect(screen.getByRole('heading', { name: 'My Documents' })).toBeTruthy();
    expect(screen.getByText('Manage your files and chat with your documents.')).toBeTruthy();
    expect(screen.getByText('Total files').previousSibling.textContent).toBe('4');
    expect(screen.getByText('58.9 KB · 1,254 tokens')).toBeTruthy();
    expect(screen.getAllByText('Indexed').length).toBeGreaterThan(1);
    expect(screen.getAllByText('Failed')[0]).toBeTruthy();
    expect(screen.getAllByText('Processing')[0]).toBeTruthy();
    expect(documentKind(files[0])).toBe('pdf');
    expect(documentStatus(files[2], [])).toBe('failed');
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
    const all = screen.getByLabelText('Select all visible documents');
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
    const drop = container.querySelector('.documents-dropzone');
    const file = new File(['x'], 'a.txt', { type: 'text/plain' });
    fireEvent.drop(drop, { dataTransfer: { files: [file] } });
    expect(p.onUploadFile).toHaveBeenCalledWith(file);
    rerender(<DocumentsPage {...props({ files: [], selectedFiles: [] })} />);
    expect(screen.getByText('No documents yet')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Chat with selected/ }).disabled).toBe(true);
    rerender(<DocumentsPage {...props({ files: [], error: 'Could not load your documents.' })} />);
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.queryByText('No documents yet')).toBeNull();
  });

  it('uses exact document tokens and responsive dimensions', () => {
    const tokens = readFileSync('src/styles/design-system.css', 'utf8');
    const css = readFileSync('src/styles/documents.css', 'utf8');
    for (const value of ['#FDECEC', '#332222', '#E8F0FE', '#1D293B', '#15803D', '#4ADE80']) expect(tokens).toContain(value);
    expect(css).toContain('max-width: 1200px');
    expect(css).toContain('padding: 32px');
    expect(css).toContain('height: 60px');
    expect(css).toContain('@media (max-width: 768px)');
  });

  it('spans the full workspace instead of the legacy two-column grid', () => {
    const css = readFileSync('src/styles/documents.css', 'utf8');
    // Legacy .documents-workspace grid confined the page to ~60% width.
    expect(css).toMatch(/\.proposed-layout \.documents-workspace \{[^}]*display: block;/);
    expect(css).toMatch(/\.proposed-layout \.documents-workspace \{[^}]*overflow-y: auto;/);
    expect(css).toMatch(/\.documents-page-inner \{[^}]*width: 100%;[^}]*max-width: 1200px;[^}]*margin: 0 auto;/);
    expect(css).toContain('.documents-page-inner > * { width: 100%; min-width: 0; }');
    expect(css).toContain('grid-template-columns: repeat(3, minmax(0, 1fr))');
    // Legacy dropzone was capped at min(460px, 100%).
    expect(css).toMatch(/\.documents-dropzone \{[^}]*width: 100%;[^}]*max-width: none;[^}]*min-height: 120px;/);
    // Approved section spacing.
    expect(css).toContain('.documents-page-header { margin-bottom: 24px; }');
    expect(css).toContain('.documents-toolbar { margin-bottom: 16px; }');
    expect(css).toContain('.documents-selection-bar { margin-bottom: 24px; }');
    expect(css).toContain('@media (max-width: 1100px) { .documents-page-inner { padding: 24px; } }');
  });
});
