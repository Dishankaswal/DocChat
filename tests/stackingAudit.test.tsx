// @vitest-environment jsdom
import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import DocumentsPage from '../src/components/chat/DocumentsPage.tsx';

const read = (path: string) => readFileSync(path, 'utf8');
const zIndexOf = (css: string, selector: string): number => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`${escaped} \\{[^}]*z-index: (\\d+);`));
  if (!match) throw new Error(`missing z-index for ${selector}`);
  return Number(match[1]);
};

afterEach(() => cleanup());

describe('portal and overlay stacking audit', () => {
  const shell = zIndexOf(read('src/index.css'), '.fullscreen-chat');

  it('every body-level portal stacks above the authenticated shell', () => {
    expect(shell).toBe(9999);
    // The only createPortal call sites in the app.
    const sources = readdirSync('src/components/chat')
      .filter((name) => name.endsWith('.jsx') || name.endsWith('.tsx'))
      .map((name) => read(`src/components/chat/${name}`))
      .join('\n');
    expect(sources.match(/createPortal\(/g)).toHaveLength(3);
    // Account popover and search chats dialog (Sidebar) and the
    // document actions menu (DocumentsPage) are portalled to
    // document.body, outside the shell stacking context.
    expect(zIndexOf(read('src/styles/sidebar.css'), '.account-popover')).toBeGreaterThan(shell);
    expect(zIndexOf(read('src/styles/sidebar.css'), '.chat-search-overlay')).toBeGreaterThan(shell);
    expect(zIndexOf(read('src/styles/documents.css'), '.doc-menu')).toBeGreaterThan(shell);
  });

  it('in-shell overlays keep their intended relative order', () => {
    const workspace = read('src/styles/workspace.css');
    const documents = read('src/styles/documents.css');
    const settings = read('src/styles/settings.css');
    // These render inside .fullscreen-chat, so their z-indexes only order
    // them against each other: viewer overlay below toast, toast below
    // the document delete dialog, settings delete dialog highest.
    const viewer = zIndexOf(workspace, '.proposed-layout .chat-workspace.viewer-open .document-viewer');
    const toast = zIndexOf(workspace, '.proposed-layout .toast');
    const docDialog = zIndexOf(documents, '.doc-dialog-backdrop');
    const settingsDialog = zIndexOf(settings, '.proposed-layout .settings-dialog-overlay');
    expect(viewer).toBeLessThan(toast);
    expect(toast).toBeLessThan(docDialog);
    expect(docDialog).toBeLessThan(settingsDialog);
  });

  it('document actions menu opens in a body portal and closes on action', () => {
    const files: import('../src/types/domain.ts').DocumentFile[] = [{
      id: '1', file_name: 'Resume.pdf', file_type: 'application/pdf',
      file_size: 60313, token_estimate: 1254, indexed_at: '2026-12-22',
      index_truncated: false, chunk_count: 3, storage_path: 'u/1',
      page_count: 2, ingestion_status: 'ready', ingestion_error: null,
      extraction_method: 'verbatim', created_at: '2026-12-22',
    }];
    render(
      <DocumentsPage
        files={files}
        selectedFiles={[]}
        indexedIds={['1']}
        indexingId={null}
        uploadProgress=""
        wouldExceedLimit={() => false}
        onToggleFile={vi.fn()}
        onSelectFiles={vi.fn()}
        onIndexFile={vi.fn()}
        onDeleteFile={vi.fn(async () => true)}
        onUploadFile={vi.fn(async () => {})}
        onRetryFile={vi.fn()}
        onRetryLoad={vi.fn()}
        onChatWithSelected={vi.fn()}
        onPreviewFile={vi.fn()}
        onDownloadFile={vi.fn()}
        onSelectForChat={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByLabelText('Actions for Resume.pdf'));
    const menu = screen.getByRole('menu', { name: 'Document actions for Resume.pdf' });
    expect(menu.parentElement).toBe(document.body);
    fireEvent.click(screen.getByRole('menuitem', { name: /Delete document/ }));
    expect(screen.queryByRole('menu')).toBeNull();
    expect(screen.getByRole('alertdialog', { name: 'Delete document?' })).toBeTruthy();
  });
});
