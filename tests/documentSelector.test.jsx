// @vitest-environment jsdom
import { createRef } from 'react';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import Composer from '../src/components/chat/Composer.jsx';
afterEach(() => cleanup());
const files = [
  { id: 'f1', file_name: 'Resume.pdf', file_type: 'application/pdf', token_estimate: 1254, indexed_at: '2026-12-22' },
  { id: 'f2', file_name: 'lion.png', file_type: 'image/png', token_estimate: 202, indexed_at: '2026-12-22' },
  { id: 'f3', file_name: 'notes.md', file_type: 'text/markdown', token_estimate: 90 },
  { id: 'f4', file_name: 'cover.pdf', file_type: 'application/pdf', token_estimate: 650 },
  { id: 'f5', file_name: 'data.csv', file_type: 'text/csv', token_estimate: 40 },
];
const renderComposer = (overrides = {}) => render(
  <Composer ref={createRef()} input="" loading={false} failedQuestion=""
    onInput={vi.fn()} onSend={vi.fn()} onStop={vi.fn()} onRetry={vi.fn()}
    files={files} selectedFiles={[]} indexedIds={['f1', 'f2']}
    wouldExceedLimit={() => false} onToggleFile={vi.fn()} onSelectFiles={vi.fn()}
    onUploadFile={vi.fn()} onOpenDocuments={vi.fn()} {...overrides} />
);

describe('unified document selector', () => {
  it('shows selected/available count, chips with +N more, and chip removal', () => {
    const onToggleFile = vi.fn();
    renderComposer({ selectedFiles: ['f1', 'f2', 'f3', 'f4'], onToggleFile });
    const trigger = screen.getByRole('button', { name: 'Documents, 4 of 5 documents selected' });
    expect(trigger.textContent).toContain('4/5');
    expect(trigger.querySelector('.sources-count').className).toContain('active');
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
    expect(screen.getByText(/1,254 tokens/)).toBeTruthy();
    expect(screen.getAllByText('Indexed').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Not indexed').length).toBeGreaterThan(0);
    const selectAll = screen.getByLabelText('Select all visible documents');
    expect(selectAll.indeterminate).toBe(true);
    fireEvent.change(screen.getByLabelText('Search documents'), { target: { value: 'lion' } });
    expect(screen.queryByLabelText('Select document Resume.pdf')).toBeNull();
    fireEvent.click(screen.getByLabelText('Select all visible documents'));
    expect(onSelectFiles).toHaveBeenCalledWith(['f1', 'f2']);
    fireEvent.change(screen.getByLabelText('Search documents'), { target: { value: 'zzz' } });
    expect(screen.getByText('No matching documents.')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Clear search' }).at(-1));
    fireEvent.click(screen.getByRole('button', { name: 'Clear selection' }));
    expect(onSelectFiles).toHaveBeenCalledWith([]);
  });

  it('manage documents navigates, Escape closes and refocuses trigger', () => {
    const onOpenDocuments = vi.fn();
    renderComposer({ onOpenDocuments });
    const trigger = screen.getByRole('button', { name: /Documents, 0 of 5/ });
    expect(trigger.querySelector('.sources-count').className).not.toContain('active');
    fireEvent.click(trigger);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Select documents' })).toBeNull();
    expect(document.activeElement).toBe(trigger);
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('button', { name: 'Manage documents' }));
    expect(onOpenDocuments).toHaveBeenCalled();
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
    expect(css).toContain('width: min(420px, calc(100vw - 32px))');
    expect(css).toContain('max-height: 300px');
    expect(css).toContain('background: var(--primary)');
    expect(css).toContain('@media (max-width: 640px)');
  });
});
