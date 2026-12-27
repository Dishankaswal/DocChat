// @vitest-environment jsdom
import { createRef, useState } from 'react';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import Composer from '../src/components/chat/Composer.tsx';
import { domRect, must } from './helpers/dom.ts';
afterEach(() => cleanup());
const files = [
  { file_size: 1024, index_truncated: false, chunk_count: 1, storage_path: null, page_count: null, ingestion_status: 'ready' as const, ingestion_error: null, extraction_method: 'verbatim' as const, created_at: null,  id: 'f1', file_name: 'Resume.pdf', file_type: 'application/pdf', token_estimate: 1254, indexed_at: '2026-12-22' },
  { file_size: 1024, index_truncated: false, chunk_count: 1, storage_path: null, page_count: null, ingestion_status: 'ready' as const, ingestion_error: null, extraction_method: 'verbatim' as const, created_at: null,  id: 'f2', file_name: 'lion.png', file_type: 'image/png', token_estimate: 202, indexed_at: '2026-12-22' },
  { file_size: 1024, indexed_at: null, index_truncated: false, chunk_count: 1, storage_path: null, page_count: null, ingestion_status: 'ready' as const, ingestion_error: null, extraction_method: 'verbatim' as const, created_at: null,  id: 'f3', file_name: 'notes.md', file_type: 'text/markdown', token_estimate: 90 },
  { file_size: 1024, indexed_at: null, index_truncated: false, chunk_count: 1, storage_path: null, page_count: null, ingestion_status: 'ready' as const, ingestion_error: null, extraction_method: 'verbatim' as const, created_at: null,  id: 'f4', file_name: 'cover.pdf', file_type: 'application/pdf', token_estimate: 650 },
  { file_size: 1024, indexed_at: null, index_truncated: false, chunk_count: 1, storage_path: null, page_count: null, ingestion_status: 'ready' as const, ingestion_error: null, extraction_method: 'verbatim' as const, created_at: null,  id: 'f5', file_name: 'data.csv', file_type: 'text/csv', token_estimate: 40 },
];
const renderComposer = (overrides = {}) => render(
  <Composer ref={createRef()} input="" loading={false} failedQuestion=""
    onInput={vi.fn()} onSend={vi.fn()} onStop={vi.fn()} onRetry={vi.fn()}
    files={files} selectedFiles={[]} indexedIds={['f1', 'f2']}
    wouldExceedLimit={() => false} onToggleFile={vi.fn()} onSelectFiles={vi.fn()}
    onUploadFile={vi.fn()} {...overrides} />
);

describe('unified document selector', () => {
  it('shows selected/available count, chips with +N more, and chip removal', () => {
    const onToggleFile = vi.fn();
    renderComposer({ selectedFiles: ['f1', 'f2', 'f3', 'f4'], onToggleFile });
    const trigger = screen.getByRole('button', { name: 'Documents, 4 of 5 documents selected' });
    expect(trigger.textContent).toContain('4/5');
    expect(must(trigger.querySelector('.sources-count')).className).toContain('active');
    expect(screen.getByRole('button', { name: 'Show all 4 selected documents' }).textContent).toContain('+1 more');
    fireEvent.click(screen.getByRole('button', { name: 'Remove Resume.pdf from selection' }));
    expect(onToggleFile).toHaveBeenCalledWith('f1');
    fireEvent.click(screen.getByRole('button', { name: 'Show all 4 selected documents' }));
    expect(screen.getByRole('dialog', { name: 'Select documents' })).toBeTruthy();
  });

  it('searches, shows real status/tokens, select-all indeterminate and clear', () => {
    const onSelectFiles = vi.fn();
    renderComposer({ selectedFiles: ['f1'], onSelectFiles });
    fireEvent.click(screen.getByRole('button', { name: /Documents, 1 of 5/ }));
    expect(screen.getByText(/, 1,254 tokens/)).toBeTruthy();
    expect(screen.getAllByTitle(/Resume\.pdf · 1,254 tokens/)).toBeTruthy();
    expect(screen.getAllByText('Indexed').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Not indexed').length).toBeGreaterThan(0);
    const selectAll = screen.getByLabelText<HTMLInputElement>('Select all visible documents');
    expect(selectAll.indeterminate).toBe(true);
    fireEvent.change(screen.getByLabelText('Search documents'), { target: { value: 'lion' } });
    expect(screen.queryByLabelText('Select document Resume.pdf')).toBeNull();
    fireEvent.click(screen.getByLabelText('Select all visible documents'));
    expect(onSelectFiles).toHaveBeenCalledWith(['f1', 'f2']);
    fireEvent.change(screen.getByLabelText('Search documents'), { target: { value: 'zzz' } });
    expect(screen.getByText('No matching documents.')).toBeTruthy();
    fireEvent.click(must(screen.getAllByRole('button', { name: 'Clear search' }).at(-1)));
    fireEvent.click(screen.getByRole('button', { name: 'Clear selection' }));
    expect(onSelectFiles).toHaveBeenCalledWith([]);
  });

  it('no manage documents link in dropdown, Escape closes and refocuses trigger', () => {
    renderComposer();
    const trigger = screen.getByRole('button', { name: /Documents, 0 of 5/ });
    expect(must(trigger.querySelector('.sources-count')).className).not.toContain('active');
    fireEvent.click(trigger);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Select documents' })).toBeNull();
    expect(document.activeElement).toBe(trigger);
    fireEvent.click(trigger);
    expect(screen.queryByRole('button', { name: 'Manage documents' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Close document selector' })).toBeTruthy();
  });

  it('empty, loading and error states are distinct', () => {
    const { rerender } = renderComposer({ files: [] });
    fireEvent.click(screen.getByRole('button', { name: /Documents, 0 of 0/ }));
    expect(screen.getByText('No documents yet.')).toBeTruthy();
    cleanup();
    renderComposer({ files: [], filesLoading: true });
    fireEvent.click(screen.getByRole('button', { name: /Documents, 0 of 0/ }));
    expect(screen.getByLabelText('Loading documents')).toBeTruthy();
    cleanup();
    const onRetryLoad = vi.fn();
    renderComposer({ files: [], filesError: 'Could not load your documents.', onRetryLoad });
    fireEvent.click(screen.getByRole('button', { name: /Documents, 0 of 0/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetryLoad).toHaveBeenCalled();
    expect(rerender).toBeTruthy();
  });

  it('selector CSS uses tokens, popover dimensions and mobile fallback', () => {
    const css = readFileSync('src/styles/workspace.css', 'utf8');
    expect(css).toContain('.document-selector');
    expect(css).toContain('width: min(356px, calc(100vw - 32px))');
    expect(css).toContain('max-height: 300px');
    expect(css).toContain('background: var(--primary)');
    expect(css).toContain('@media (max-width: 640px)');
  });
});

describe('documents dropdown dismissal', () => {
  const panel = (container: HTMLElement) => container.querySelector('#composer-documents-panel');
  const openPanel = () => fireEvent.click(screen.getByRole('button', { name: /Documents, \d+ of 5/ }));

  it('close icon plays exit animation before unmount and preserves selection', () => {
    vi.useFakeTimers();
    const onSelectFiles = vi.fn();
    const { container } = renderComposer({ selectedFiles: ['f1', 'f2'], onSelectFiles });
    openPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Close document selector' }));
    expect(panel(container)).toBeTruthy();
    expect(must(panel(container)).className).toContain('closing');
    expect(screen.queryByRole('dialog', { name: 'Select documents' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /Documents, 2 of 5/ }));
    act(() => { vi.advanceTimersByTime(179); });
    expect(panel(container)).toBeTruthy();
    act(() => { vi.advanceTimersByTime(1); });
    expect(panel(container)).toBeNull();
    expect(onSelectFiles).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('typing or clicking in the message input dismisses without blocking input', () => {
    vi.useFakeTimers();
    const onInput = vi.fn();
    const { container } = renderComposer({ onInput });
    openPanel();
    const textarea = screen.getByLabelText('Ask a question about your documents');
    fireEvent.change(textarea, { target: { value: 'hello' } });
    expect(onInput).toHaveBeenCalledWith('hello');
    expect(must(panel(container)).className).toContain('closing');
    act(() => { vi.advanceTimersByTime(180); });
    expect(panel(container)).toBeNull();
    openPanel();
    fireEvent.mouseDown(textarea);
    expect(must(panel(container)).className).toContain('closing');
    act(() => { vi.advanceTimersByTime(180); });
    expect(panel(container)).toBeNull();
    vi.useRealTimers();
  });

  it('outside click, trigger toggle and attach control dismiss; search and select stay open', () => {
    vi.useFakeTimers();
    const onToggleFile = vi.fn();
    const { container } = renderComposer({ onToggleFile });
    openPanel();
    fireEvent.change(screen.getByLabelText('Search documents'), { target: { value: 'lion' } });
    fireEvent.click(screen.getByLabelText('Select document lion.png'));
    expect(onToggleFile).toHaveBeenCalledWith('f2');
    expect(must(panel(container)).className).not.toContain('closing');
    fireEvent.mouseDown(document.body);
    expect(must(panel(container)).className).toContain('closing');
    act(() => { vi.advanceTimersByTime(180); });
    openPanel();
    fireEvent.click(screen.getByRole('button', { name: /Documents, 0 of 5/ }));
    expect(must(panel(container)).className).toContain('closing');
    act(() => { vi.advanceTimersByTime(180); });
    openPanel();
    fireEvent.click(screen.getByLabelText('Attach document'));
    expect(must(panel(container)).className).toContain('closing');
    act(() => { vi.advanceTimersByTime(180); });
    expect(panel(container)).toBeNull();
    vi.useRealTimers();
  });

  it('reopening during the exit animation cancels unmount', () => {
    vi.useFakeTimers();
    const { container } = renderComposer();
    openPanel();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(must(panel(container)).className).toContain('closing');
    openPanel();
    expect(must(panel(container)).className).not.toContain('closing');
    act(() => { vi.advanceTimersByTime(500); });
    expect(panel(container)).toBeTruthy();
    vi.useRealTimers();
  });

  it('reduced motion dismisses immediately', () => {
    const original = window.matchMedia;
    window.matchMedia = vi.fn().mockReturnValue({ matches: true });
    const { container } = renderComposer();
    openPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Close document selector' }));
    expect(panel(container)).toBeNull();
    window.matchMedia = original;
  });

  it('transition CSS matches the approved timing and containment', () => {
    const css = readFileSync('src/styles/workspace.css', 'utf8');
    expect(css).toContain('animation: document-selector-in var(--motion-base) var(--ease-out)');
    expect(css).toContain('animation: document-selector-out var(--motion-base) var(--ease-in) forwards');
    expect(css).toContain('transform: translateY(5px)');
    expect(css).toContain('max-width: calc(100vw - 32px)');
    expect(css).toContain('.document-selector.closing');
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{\s*\.fullscreen-chat\.proposed-layout \.document-selector/);
  });
});

describe('documents dropdown visual refinement', () => {
  it('icon-free aligned rows, footer count and blue clear, heading single line', () => {
    const { container } = renderComposer({ selectedFiles: ['f1'] });
    fireEvent.click(screen.getByRole('button', { name: /Documents, 1 of 5/ }));
    const panelEl = must(container.querySelector<HTMLElement>('#composer-documents-panel'));
    expect(panelEl.querySelector('.doc-file-icon')).toBeNull();
    expect(must(panelEl.querySelector('.sources-popover-head strong')).textContent).toBe('Select documents');
    expect(must(panelEl.querySelector('.sources-popover-head small')).textContent).toBe('Choose documents for this conversation.');
    const row = must(panelEl.querySelector('.sources-item'));
    expect(row.querySelector('input[type="checkbox"]')).toBeTruthy();
    expect(must(row.querySelector('.sources-item-name')).textContent).toContain('Resume.pdf');
    expect(must(row.querySelector('.doc-status')).textContent).toContain('Indexed');
    const footer = must(panelEl.querySelector('.sources-footer'));
    expect(footer.textContent).toContain('1 of 5 selected');
    expect(must(footer.querySelector('button')).textContent).toBe('Clear selection');
    const css = readFileSync('src/styles/workspace.css', 'utf8');
    const block = css.slice(css.indexOf('Documents dropdown visual refinement'));
    expect(block).toContain('width: min(356px, calc(100vw - 32px))');
    expect(block).toContain('white-space: nowrap');
    expect(block).toContain('background: transparent');
    expect(block).toContain('border: 1px solid var(--border)');
    expect(block).toContain('color: var(--primary)');
  });
});

describe('selector clearance above the chips row', () => {
  // Composer top edge in viewport coordinates; chips appearing move
  // it up because the composer is anchored to the bottom.
  let wrapTop = 600;
  const originalRect = HTMLElement.prototype.getBoundingClientRect;
  const mockRects = () => {
    HTMLElement.prototype.getBoundingClientRect = function rect() {
      if (this.classList?.contains('input-wrapper')) {
        return domRect(280, wrapTop, 642, 768 - wrapTop - 40);
      }
      if (this.classList?.contains('documents-btn')) {
        return domRect(330, 686, 150, 32);
      }
      return originalRect.call(this);
    };
  };
  afterEach(() => { HTMLElement.prototype.getBoundingClientRect = originalRect; wrapTop = 600; });

  const Harness = () => {
    const [selectedFiles, setSelectedFiles] = useState(['f1', 'f2']);
    return (
      <Composer ref={createRef()} input="" loading={false} failedQuestion=""
        onInput={vi.fn()} onSend={vi.fn()} onStop={vi.fn()} onRetry={vi.fn()}
        files={files} selectedFiles={selectedFiles} indexedIds={['f1', 'f2']}
        wouldExceedLimit={() => false}
        onToggleFile={(id) => setSelectedFiles((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))}
        onSelectFiles={setSelectedFiles} onUploadFile={vi.fn()} />
    );
  };

  it('anchors above the composer so chip remove icons stay clickable, and removal keeps it open with counts in sync', () => {
    mockRects();
    const { container } = render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: /Documents, 2 of 5/ }));
    const panelEl = must(container.querySelector<HTMLElement>('#composer-documents-panel'));
    // The position comes from the wrapper, not a cached viewport offset.
    expect(panelEl.parentElement).toBe(container.querySelector('.input-wrapper'));
    expect(panelEl.style.bottom).toBe('');
    expect(panelEl.style.left).toBe('');
    expect(panelEl.style.maxHeight).toBe('520px');
    const remove = screen.getByRole('button', { name: 'Remove Resume.pdf from selection' });
    fireEvent.mouseDown(remove);
    fireEvent.click(remove);
    expect(container.querySelector('#composer-documents-panel')).toBe(panelEl);
    expect(panelEl.className).not.toContain('closing');
    expect(screen.queryByRole('button', { name: 'Remove Resume.pdf from selection' })).toBeNull();
    expect(screen.getByRole('button', { name: /Documents, 1 of 5/ }).textContent).toContain('1/5');
    expect(must(panelEl.querySelector('.sources-footer')).textContent).toContain('1 of 5 selected');
    expect(screen.getByLabelText<HTMLInputElement>('Select document Resume.pdf').checked).toBe(false);
    expect(screen.getByLabelText<HTMLInputElement>('Select document lion.png').checked).toBe(true);
    // The same relative anchor remains active as the composer collapses.
    expect(panelEl.parentElement).toBe(container.querySelector('.input-wrapper'));
  });

  it('panel bottom clears the chips row in a stateful select-while-open flow', () => {
    mockRects();
    wrapTop = 634;
    const Stateful = () => {
      const [selectedFiles, setSelectedFiles] = useState<string[]>([]);
      return (
        <Composer ref={createRef()} input="" loading={false} failedQuestion=""
          onInput={vi.fn()} onSend={vi.fn()} onStop={vi.fn()} onRetry={vi.fn()}
          files={files} selectedFiles={selectedFiles} indexedIds={['f1', 'f2']}
          wouldExceedLimit={() => false}
          onToggleFile={(id) => {
            wrapTop = selectedFiles.includes(id) ? 634 : 600;
            setSelectedFiles((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
          }}
          onSelectFiles={setSelectedFiles} onUploadFile={vi.fn()} />
      );
    };
    const { container } = render(<Stateful />);
    fireEvent.click(screen.getByRole('button', { name: /Documents, 0 of 5/ }));
    const panelEl = must(container.querySelector<HTMLElement>('#composer-documents-panel'));
    expect(panelEl.parentElement).toBe(container.querySelector('.input-wrapper'));
    fireEvent.click(screen.getByLabelText('Select document Resume.pdf'));
    expect(screen.getByRole('button', { name: 'Remove Resume.pdf from selection' })).toBeTruthy();
    expect(panelEl.style.bottom).toBe('');
    expect(panelEl.className).not.toContain('closing');
    // Removing the chip shrinks the composer and the panel follows it.
    const remove = screen.getByRole('button', { name: 'Remove Resume.pdf from selection' });
    fireEvent.mouseDown(remove);
    fireEvent.click(remove);
    expect(panelEl.style.bottom).toBe('');
    expect(panelEl.className).not.toContain('closing');
    expect(screen.getByRole('button', { name: /Documents, 0 of 5/ }).textContent).toContain('0/5');
    expect(must(panelEl.querySelector('.sources-footer')).textContent).toContain('0 of 5 selected');
  });
});

describe('composer stability while selecting', () => {
  it('collapses the mounted chips strip when empty and expands it only for selection', () => {
    const { container, rerender } = renderComposer({ selectedFiles: [] });
    const strip = must(container.querySelector('.selected-doc-chips'));
    expect(strip).toBeTruthy();
    expect(strip.getAttribute('aria-hidden')).toBe('true');
    expect(strip.classList.contains('has-selection')).toBe(false);
    rerender(
      <Composer ref={createRef()} input="" loading={false} failedQuestion=""
        onInput={vi.fn()} onSend={vi.fn()} onStop={vi.fn()} onRetry={vi.fn()}
        files={files} selectedFiles={['f1', 'f2', 'f3', 'f4', 'f5']} indexedIds={['f1', 'f2']}
        wouldExceedLimit={() => false} onToggleFile={vi.fn()} onSelectFiles={vi.fn()}
        onUploadFile={vi.fn()} />
    );
    // Same node, now populated: no mount/unmount height change.
    expect(container.querySelector('.selected-doc-chips')).toBe(strip);
    expect(strip.getAttribute('aria-hidden')).toBeNull();
    const css = readFileSync('src/styles/workspace.css', 'utf8');
    expect(strip.classList.contains('has-selection')).toBe(true);
    expect(css).toMatch(/\.selected-doc-chips \{[^}]*height: 0;[^}]*margin-bottom: 0;/);
    expect(css).toMatch(/\.selected-doc-chips\.has-selection \{[^}]*height: 26px;/);
    expect(css).toContain('bottom: calc(100% + 10px)');
    expect(css).toContain('flex-wrap: nowrap');
    expect(css).toContain('overflow-x: auto');
  });

  it('selecting and deselecting every document keeps the panel, search and scroll', () => {
    const Stateful = () => {
      const [selectedFiles, setSelectedFiles] = useState<string[]>([]);
      return (
        <Composer ref={createRef()} input="" loading={false} failedQuestion=""
          onInput={vi.fn()} onSend={vi.fn()} onStop={vi.fn()} onRetry={vi.fn()}
          files={files} selectedFiles={selectedFiles} indexedIds={['f1', 'f2']}
          wouldExceedLimit={() => false}
          onToggleFile={(id) => setSelectedFiles((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))}
          onSelectFiles={setSelectedFiles} onUploadFile={vi.fn()} />
      );
    };
    const { container } = render(<Stateful />);
    fireEvent.click(screen.getByRole('button', { name: /Documents, 0 of 5/ }));
    const panel = must(container.querySelector('#composer-documents-panel'));
    const list = must(panel.querySelector('.sources-list'));
    list.scrollTop = 40;
    fireEvent.change(screen.getByLabelText('Search documents'), { target: { value: 'p' } });
    for (const name of ['Resume.pdf', 'lion.png', 'cover.pdf']) {
      fireEvent.click(screen.getByLabelText(`Select document ${name}`));
      expect(container.querySelector('#composer-documents-panel')).toBe(panel);
      expect(panel.className).not.toContain('closing');
    }
    expect(screen.getByLabelText<HTMLInputElement>('Search documents').value).toBe('p');
    expect(panel.querySelector('.sources-list')).toBe(list);
    expect(list.scrollTop).toBe(40);
    // Only the footer counter remains; no redundant header counter.
    expect(must(panel.querySelector('.sources-select-all')).textContent).not.toMatch(/\d+ selected/);
    expect(must(panel.querySelector('.sources-footer')).textContent).toContain('3 of 5 selected');
    fireEvent.change(screen.getByLabelText('Search documents'), { target: { value: '' } });
    for (const name of ['Resume.pdf', 'lion.png', 'notes.md', 'cover.pdf', 'data.csv']) {
      const box = screen.getByLabelText<HTMLInputElement>(`Select document ${name}`);
      if (!box.checked) fireEvent.click(box);
    }
    expect(must(panel.querySelector('.sources-footer')).textContent).toContain('5 of 5 selected');
    fireEvent.click(screen.getByRole('button', { name: 'Clear selection' }));
    expect(panel.className).not.toContain('closing');
    expect(must(panel.querySelector('.sources-footer')).textContent).toContain('0 of 5 selected');
  });
});
