// @vitest-environment jsdom
import { createRef } from 'react';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import Composer from '../src/components/chat/Composer.tsx';
import MessageList from '../src/components/chat/MessageList.tsx';
import { must } from './helpers/dom.ts';

afterEach(() => cleanup());
const files = [
  { file_type: 'application/pdf', file_size: 1024, token_estimate: 100, indexed_at: null, index_truncated: false, chunk_count: 1, storage_path: null, ingestion_status: 'ready' as const, ingestion_error: null, extraction_method: 'verbatim' as const, created_at: null,  id: 'f1', file_name: 'Report.pdf', page_count: 8 },
  { file_type: 'application/pdf', file_size: 1024, token_estimate: 100, indexed_at: null, index_truncated: false, chunk_count: 1, storage_path: null, ingestion_status: 'ready' as const, ingestion_error: null, extraction_method: 'verbatim' as const, created_at: null,  id: 'f2', file_name: 'Notes.txt', page_count: null },
];

describe('reference chat composer', () => {
  it('has plus attach, unified Documents selector and circular send/stop controls', () => {
    const { rerender } = render(
      <Composer ref={createRef()} input="hello" loading={false} failedQuestion=""
        onInput={vi.fn()} onSend={vi.fn()} onStop={vi.fn()} onRetry={vi.fn()}
        files={files} selectedFiles={[]} wouldExceedLimit={() => false}
        onToggleFile={vi.fn()} onUploadFile={vi.fn()} />
    );
    expect(screen.getByLabelText('Attach document')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Knowledge/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Documents, 0 of 2 documents selected' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Send message' })).toBeTruthy();
    expect(screen.getByPlaceholderText('How can DocChat help you?')).toBeTruthy();

    rerender(
      <Composer ref={createRef()} input="" loading failedQuestion=""
        onInput={vi.fn()} onSend={vi.fn()} onStop={vi.fn()} onRetry={vi.fn()}
        files={files} selectedFiles={[]} wouldExceedLimit={() => false}
        onToggleFile={vi.fn()} onUploadFile={vi.fn()} />
    );
    expect(screen.getByRole('button', { name: 'Stop generating' })).toBeTruthy();
  });

  it('Documents lists all existing documents and selects without re-uploading', () => {
    const onToggleFile = vi.fn();
    render(
      <Composer ref={createRef()} input="" loading={false} failedQuestion=""
        onInput={vi.fn()} onSend={vi.fn()} onStop={vi.fn()} onRetry={vi.fn()}
        files={files} selectedFiles={['f1']} wouldExceedLimit={() => false}
        onToggleFile={onToggleFile} onUploadFile={vi.fn()} />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Documents, 1 of 2 documents selected' }));
    expect(screen.getByRole('dialog', { name: 'Select documents' })).toBeTruthy();
    expect(screen.getAllByText('Report.pdf').length).toBeGreaterThan(0);
    expect(screen.getByText('Notes.txt')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Select document Notes.txt'));
    expect(onToggleFile).toHaveBeenCalledWith('f2');
  });
});

describe('reference conversation', () => {
  it('shows collapsible analysed status, markdown, table, highlighted code and citations', () => {
    const onOpenCitation = vi.fn();
    render(
      <MessageList
        messages={[
          { role: 'user' as const, content: 'Summarise it' },
          {
            role: 'assistant' as const,
            content: '## Key findings\n\n| Item | Value |\n| --- | --- |\n| Cost | Lower |\n\n```js\nconst total = 42;\n```\n\nSource [1]',
            citations: [{ citation: 1, documentId: 'f1', fileName: 'Report.pdf', pageNumber: 4, chunkIndex: 3, content: 'Excerpt', similarity: 0.9 }],
          },
        ]}
        loading={false} copiedIndex={undefined} onSendPrompt={vi.fn()} onCopy={vi.fn()}
        onRegenerate={vi.fn()} onOpenCitation={onOpenCitation}
      />
    );
    expect(screen.getByText(/Analysed 1 document/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Key findings' })).toBeTruthy();
    expect(screen.getByRole('table')).toBeTruthy();
    expect(document.querySelector('.code-token-keyword')?.textContent).toBe('const');
    fireEvent.click(must(document.querySelector('.citation-chip')));
    expect(onOpenCitation).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Copy answer' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Regenerate answer' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /like|dislike/i })).toBeNull();
  });

  it('anchors a new user question near the top of the scroller', () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    const props = {
      loading: false, copiedIndex: undefined, onSendPrompt: vi.fn(), onCopy: vi.fn(),
      onRegenerate: vi.fn(), onOpenCitation: vi.fn(),
    };
    const { rerender } = render(<MessageList {...props} messages={[]} />);
    rerender(
      <MessageList
        {...props}
        loading
        messages={[
          { id: 'u1', role: 'user' as const, content: 'New question' },
          { id: 'a1', role: 'assistant' as const, content: '', citations: [], status: 'pending' as const },
        ]}
      />
    );
    expect(scrollIntoView).toHaveBeenCalledWith(expect.objectContaining({ block: 'start' }));
    expect(document.querySelector('[data-message-anchor="latest-user"]')).toBeTruthy();
    expect(document.querySelector('.message-scroller-spacer')).toBeTruthy();
  });

  it('keeps reference styles scoped to the chosen light theme, not the OS', () => {
    const css = readFileSync('src/index.css', 'utf8');
    expect(css).toContain('.anything-layout .composer-attach-btn');
    expect(css).toContain('.anything-layout .message-scroller-spacer');
    expect(css).toContain(":root[data-theme='light'] .anything-layout");
    expect(css).not.toContain('prefers-color-scheme');
    expect(css).toContain('background: var(--chat-accent)');
  });
});
