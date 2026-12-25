// @vitest-environment jsdom
import { createRef, useState } from 'react';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import Composer from '../src/components/chat/Composer.jsx';

afterEach(() => cleanup());

const files = [
  { id: 'f1', file_name: 'lease.pdf', file_type: 'application/pdf', token_estimate: 120, ingestion_status: 'ready' },
  { id: 'f2', file_name: 'broken.pdf', file_type: 'application/pdf', token_estimate: 80, ingestion_status: 'failed' },
];

// Mirrors ChatInterface: pending prompt preserved, selection state
// shared, Continue submits, dismissal cancels without submitting.
function Harness({ onSubmit }) {
  const [pendingPrompt, setPendingPrompt] = useState('');
  const [openRequest, setOpenRequest] = useState(0);
  const [selectedFiles, setSelectedFiles] = useState([]);
  return (
    <>
      <button
        type="button"
        onClick={() => { setPendingPrompt('Summarise this document'); setOpenRequest((n) => n + 1); }}
      >
        Suggested prompt
      </button>
      <Composer
        ref={createRef()} input="" loading={false} failedQuestion=""
        onInput={vi.fn()} onSend={vi.fn()} onStop={vi.fn()} onRetry={vi.fn()}
        files={files} selectedFiles={selectedFiles} indexedIds={[]}
        wouldExceedLimit={() => false}
        onToggleFile={(id) => setSelectedFiles((prev) => (
          prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
        ))}
        onSelectFiles={setSelectedFiles} onUploadFile={vi.fn()}
        pendingPrompt={pendingPrompt}
        selectorOpenRequest={openRequest}
        onContinuePendingPrompt={(prompt) => { setPendingPrompt(''); onSubmit(prompt, selectedFiles); }}
        onCancelPendingPrompt={() => setPendingPrompt('')}
      />
    </>
  );
}

describe('suggested prompt document gate', () => {
  it('opens selector, Continue disabled until eligible selection, submits preserved prompt once', () => {
    const onSubmit = vi.fn();
    render(<Harness onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole('button', { name: 'Suggested prompt' }));
    expect(screen.getByRole('dialog', { name: 'Select documents' })).toBeTruthy();
    expect(screen.getByText('Select a document to continue.')).toBeTruthy();
    const continueBtn = screen.getByRole('button', { name: 'Continue' });
    expect(continueBtn.disabled).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();

    // Failed documents are not eligible even if somehow selected.
    fireEvent.click(screen.getByLabelText('Select document broken.pdf'));
    expect(screen.getByRole('button', { name: 'Continue' }).disabled).toBe(true);

    fireEvent.click(screen.getByLabelText('Select document broken.pdf'));
    fireEvent.click(screen.getByLabelText('Select document lease.pdf'));
    expect(screen.getByRole('button', { name: 'Continue' }).disabled).toBe(false);
    const submitBtn = screen.getByRole('button', { name: 'Continue' });
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith('Summarise this document', ['f1']);
  });

  it('dismissal cancels pending prompt without submitting', () => {
    const onSubmit = vi.fn();
    render(<Harness onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole('button', { name: 'Suggested prompt' }));
    fireEvent.click(screen.getByLabelText('Select document lease.pdf'));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onSubmit).not.toHaveBeenCalled();
    // Reopening manually shows no pending bar: the prompt was cancelled.
    fireEvent.click(screen.getByRole('button', { name: /Documents, 1 of 2/ }));
    expect(screen.queryByText('Select a document to continue.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
  });

  it('outside click also cancels', () => {
    const onSubmit = vi.fn();
    render(<Harness onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole('button', { name: 'Suggested prompt' }));
    fireEvent.mouseDown(document.body);
    fireEvent.click(screen.getByRole('button', { name: /Documents, 0 of 2/ }));
    expect(screen.queryByText('Select a document to continue.')).toBeNull();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('wiring: suggested prompts route through gate, selected retain direct send, server validates readiness', () => {
    const shell = readFileSync('src/components/ChatInterface.jsx', 'utf8');
    expect(shell).toContain('handleSuggestedPrompt');
    expect(shell).toContain('eligibleSelectedCount > 0');
    expect(shell).toContain('chat.sendMessage(prompt)');
    expect(shell).toContain('setSelectorOpenRequest');
    const server = readFileSync('netlify/functions/gemini.mjs', 'utf8');
    expect(server).toContain('ingestion_status');
    expect(server).toContain('not ready yet');
    expect(server).toContain(".eq('user_id', user.id)");
    const css = readFileSync('src/styles/workspace.css', 'utf8');
    expect(css).toContain('.sources-pending-prompt');
    expect(css).toContain('background: var(--primary)');
    expect(css).toContain('color: var(--primary-foreground, #fff)');
  });
});
