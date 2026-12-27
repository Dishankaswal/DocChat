// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
vi.mock('../src/data/docchatRepository.ts', () => ({
  docChatRepository: { createSignedDocumentUrl: async () => null },
}));
import DocumentViewer from '../src/components/chat/DocumentViewer.tsx';
import { must } from './helpers/dom.ts';
afterEach(() => cleanup());

const sidebarCss = readFileSync('src/styles/sidebar.css', 'utf8');
const workspaceCss = readFileSync('src/styles/workspace.css', 'utf8');

describe('final workspace polish', () => {
  it('centres the account row with equal margins and aligned parts', () => {
    expect(sidebarCss).toContain('.minimalist-sidebar .sidebar-account {\n  width: 100%;\n  margin-inline: auto;');
    expect(sidebarCss).toContain('.minimalist-sidebar.collapsed .sidebar-account {\n  width: 38px;\n  margin-inline: auto;\n  justify-content: center;');
    expect(sidebarCss).toContain('align-self: center');
    // Coordinated collapse/expand stays in the approved range and
    // manual dragging disables the transition.
    expect(sidebarCss).toContain('width var(--motion-panel) var(--ease-standard)');
    expect(sidebarCss).toContain('.sidebar-resizing .minimalist-sidebar {\n  transition: none;');
    expect(sidebarCss).toContain('transition: opacity var(--motion-fast) var(--ease-standard), visibility 0s var(--motion-fast)');
  });

  it('uses one subtle scrollbar treatment across workspace scroll areas', () => {
    for (const area of [
      '.sidebar-content',
      '.chat-messages-area',
      '.document-selector .sources-list',
      '.document-viewer-excerpt-scroll',
      '.document-viewer-scroll',
      '.app-panel-scroll',
      '.documents-table-wrap',
    ]) {
      expect(workspaceCss).toContain(area);
      expect(workspaceCss).toContain(`${area}::-webkit-scrollbar`);
    }
    expect(workspaceCss).toContain('scrollbar-width: thin');
    expect(workspaceCss).toContain('scrollbar-color: var(--border) transparent');
  });
});

describe('source dividers and cited page', () => {
  it('draws a single 1px line in an invisible hit area, blue on hover/drag', () => {
    expect(workspaceCss).toContain('.viewer-divider::after');
    expect(workspaceCss).toContain('width: 1px');
    expect(workspaceCss).toContain('.chat-workspace.viewer-dragging .viewer-divider::after');
    expect(workspaceCss).toContain('border-left: 0');
    expect(workspaceCss).toContain('cursor: col-resize');
    expect(workspaceCss).toContain('cursor: row-resize');
    expect(workspaceCss).toContain('.excerpt-divider::after');
    expect(workspaceCss).toContain('height: 1px');
  });

  it('cited page button returns to the cited page and is labelled distinctly', () => {
    const file = { file_size: 1024, token_estimate: 100, indexed_at: null, index_truncated: false, chunk_count: 1, ingestion_status: 'ready' as const, ingestion_error: null, extraction_method: 'verbatim' as const, created_at: null,  id: 'f1', file_name: 'lease.pdf', file_type: 'application/pdf', storage_path: 'u1/lease.pdf', page_count: 9 };
    const citation = { documentId: 'f1', chunkIndex: 0, pageNumber: 3, content: 'Rent is due.' };
    render(<DocumentViewer file={file} citation={citation} onClose={vi.fn()} />);
    expect(screen.getByLabelText<HTMLInputElement>('Page number').value).toBe('3');
    fireEvent.change(screen.getByLabelText('Page number'), { target: { value: '7' } });
    expect(screen.getByLabelText<HTMLInputElement>('Page number').value).toBe('7');
    expect(screen.getByText(/viewing page 7/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Go to cited page 3' }));
    expect(screen.getByLabelText<HTMLInputElement>('Page number').value).toBe('3');
    // Excerpt stays open: the button does not toggle the details.
    expect(must(document.querySelector<HTMLDetailsElement>('.document-viewer-excerpt')).open).toBe(true);
  });
});
