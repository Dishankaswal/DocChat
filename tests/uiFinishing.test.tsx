// @vitest-environment jsdom
import { createRef } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
afterEach(() => cleanup());
import { readFileSync } from 'node:fs';
import Composer from '../src/components/chat/Composer.tsx';
import { excerptHighlights } from '../src/utils/pdfHighlight.ts';

const css = readFileSync('src/styles/workspace.css', 'utf8');
const files = [
  { file_size: 1024, indexed_at: null, index_truncated: false, chunk_count: 1, storage_path: null, page_count: null, ingestion_status: 'ready' as const, ingestion_error: null, extraction_method: 'verbatim' as const, created_at: null,  id: '1', file_name: 'alpha.pdf', file_type: 'application/pdf', token_estimate: 10 },
  { file_size: 1024, indexed_at: null, index_truncated: false, chunk_count: 1, storage_path: null, page_count: null, ingestion_status: 'ready' as const, ingestion_error: null, extraction_method: 'verbatim' as const, created_at: null,  id: '2', file_name: 'beta.pdf', file_type: 'application/pdf', token_estimate: 20 },
];
function renderComposer(selected: string[], onToggle = vi.fn()) {
  return render(<Composer input="" loading={false} onInput={() => {}} onSend={() => {}}
    files={files} selectedFiles={selected} indexedIds={['1']} onToggleFile={onToggle}
    onSelectFiles={() => {}} onUploadFile={() => {}} ref={createRef()} />);
}

describe('document selector stability', () => {
  it('chip removal keeps selector open; outside and Escape close', () => {
    const onToggle = vi.fn();
    renderComposer(['1'], onToggle);
    fireEvent.click(screen.getByRole('button', { name: /Documents, 1 of 2/ }));
    expect(screen.getByRole('dialog', { name: 'Select documents' })).toBeTruthy();
    const chipBtn = screen.getByRole('button', { name: 'Remove alpha.pdf from selection' });
    fireEvent.mouseDown(chipBtn);
    fireEvent.click(chipBtn);
    expect(onToggle).toHaveBeenCalledWith('1');
    expect(screen.getByRole('dialog', { name: 'Select documents' })).toBeTruthy();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('dialog', { name: 'Select documents' })).toBeNull();
  });
  it('selecting, searching and clearing keep it open with synced counts', () => {
    renderComposer(['1']);
    fireEvent.click(screen.getByRole('button', { name: /Documents, 1 of 2/ }));
    fireEvent.change(screen.getByLabelText('Search documents'), { target: { value: 'beta' } });
    expect(screen.getByRole('dialog', { name: 'Select documents' })).toBeTruthy();
    expect(screen.getByText('1 of 2 selected')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear selection' }));
    expect(screen.getByRole('dialog', { name: 'Select documents' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Select documents' })).toBeNull();
  });
});

describe('pdf viewer finishing', () => {
  it('highlights only exact text-item matches', () => {
    const items = [
      { str: 'Rent is AUD 650 per week', transform: [1, 0, 0, 12, 72, 200], width: 180, height: 12 },
      { str: 'Unrelated sentence here', transform: [1, 0, 0, 12, 72, 300], width: 180, height: 12 },
    ];
    const out = excerptHighlights(items, 'The rent is AUD 650 per week, payable fortnightly.', { width: 612, height: 792 });
    expect(out).toHaveLength(1);
    expect(out[0].left).toBeCloseTo(11.76, 1);
  });
  it('zoom control dimensions, highlight colours, cursor and transitions in CSS', () => {
    expect(css).toContain('.pdf-zoom-select { width: 92px;');
    expect(css).toContain('.pdf-tool-btn { width: 32px; height: 32px;');
    // PDF page highlights keep their colour; the excerpt surface
    // itself is neutral and theme-aware.
    expect(css).toContain('.pdf-highlight { position: absolute; background: #FFF1AB;');
    expect(css).toContain('background: var(--excerpt-surface)');
    expect(css).not.toContain('background: #FFF1AB; color: #202938');
    expect(css).toContain('ui-page-in var(--motion-base)');
    expect(css).toContain('ui-chip-in var(--motion-fast)');
    expect(css).toContain('ui-menu-in var(--motion-fast)');
    expect(css).toContain("fill='%232563EB'");
    expect(css).toContain('prefers-reduced-motion: reduce');
  });
  it('no iframe embed remains in the viewer', () => {
    const src = readFileSync('src/components/chat/DocumentViewer.tsx', 'utf8');
    expect(src).not.toContain('<iframe');
    expect(src).toContain("import('pdfjs-dist')");
    expect(src).toContain('Unable to load document preview');
    expect(src).toContain('Fit width');
  });
});
