// @vitest-environment jsdom
import { createRef } from 'react';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import Sidebar from '../src/components/chat/Sidebar.tsx';
import Composer from '../src/components/chat/Composer.tsx';
import MessageList from '../src/components/chat/MessageList.tsx';
import DocumentViewer from '../src/components/chat/DocumentViewer.tsx';
import { must } from './helpers/dom.ts';

vi.mock('../src/supabaseClient.ts', () => ({
  default: { auth: {}, from: vi.fn(), rpc: vi.fn() },
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const turns = [
  { id: 'a1', role: 'assistant' as const, content: 'First answer', citations: [] },
  { id: 'a2', role: 'assistant' as const, content: 'Second answer', citations: [] },
];
const listProps = {
  loading: false,
  copiedId: null,
  onSendPrompt: vi.fn(),
  onRegenerate: vi.fn(),
  onOpenCitation: vi.fn(),
};

describe('local copy feedback', () => {
  it('shows independent check and Copied tooltip per response, then restores', async () => {
    vi.useFakeTimers();
    const onCopy = vi.fn(async () => true);
    render(<MessageList {...listProps} onCopy={onCopy} messages={turns} />);
    const buttons = screen.getAllByRole('button', { name: 'Copy answer' });
    fireEvent.click(buttons[0]);
    fireEvent.click(buttons[1]);
    await act(async () => {});
    const copied = screen.getAllByRole('button', { name: 'Copied' });
    expect(copied).toHaveLength(2);
    copied.forEach((button) => {
      expect(button.dataset.tooltip).toBe('Copied');
      expect(button.querySelector('[data-icon="check"]')).toBeTruthy();
    });
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getAllByRole('button', { name: 'Copy answer' })).toHaveLength(2);
  });

  it('does not show success when copying fails', async () => {
    const onCopy = vi.fn(async () => false);
    render(<MessageList {...listProps} onCopy={onCopy} messages={turns} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Copy answer' })[0]);
    await act(async () => {});
    expect(screen.queryByRole('button', { name: 'Copied' })).toBeNull();
  });

  it('clears the feedback timer on unmount', async () => {
    vi.useFakeTimers();
    const clearSpy = vi.spyOn(globalThis, 'clearTimeout');
    const onCopy = vi.fn(async () => true);
    const { unmount } = render(
      <MessageList {...listProps} onCopy={onCopy} messages={turns} />
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'Copy answer' })[0]);
    await act(async () => {});
    expect(screen.getByRole('button', { name: 'Copied' })).toBeTruthy();
    clearSpy.mockClear();
    unmount();
    expect(clearSpy).toHaveBeenCalled();
  });

  it('has no global Answer copied toast in the hook', () => {
    const hook = readFileSync('src/hooks/useDocChat.ts', 'utf8');
    expect(hook).not.toContain('Answer copied');
    expect(hook).toContain("showToast('Could not copy the answer')");
    expect(hook).toContain("showToast('Document deleted')");
  });
});

describe('cited excerpt copy', () => {
  const file = { file_size: 1024, token_estimate: 100, indexed_at: null, index_truncated: false, chunk_count: 1, storage_path: null, page_count: null, ingestion_status: 'ready' as const, ingestion_error: null, extraction_method: 'verbatim' as const, created_at: null,  id: 'f1', file_name: 'lease.pdf', file_type: 'application/pdf' };
  const citation = { content: 'Rent is due monthly.', pageNumber: 2, chunkIndex: 0 };

  it('copies the excerpt with local check feedback and restores', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    render(<DocumentViewer file={file} citation={citation} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy cited excerpt' }));
    await act(async () => {});
    expect(writeText).toHaveBeenCalledWith('Rent is due monthly.');
    const copied = screen.getByRole('button', { name: 'Excerpt copied' });
    expect(copied.dataset.tooltip).toBe('Copied');
    expect(copied.querySelector('[data-icon="check"]')).toBeTruthy();
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByRole('button', { name: 'Copy cited excerpt' })).toBeTruthy();
  });

  it('shows a local failure tooltip when excerpt copying fails', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn(async () => { throw new Error('denied'); }) },
      configurable: true,
    });
    render(<DocumentViewer file={file} citation={citation} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy cited excerpt' }));
    await act(async () => {});
    const button = screen.getByRole('button', { name: 'Copy cited excerpt' });
    expect(button.dataset.tooltip).toBe('Could not copy');
    expect(button.querySelector('[data-icon="copy"]')).toBeTruthy();
  });
});

describe('standardised sidebar icons', () => {
  const sidebarProps = (open: boolean) => ({
    open,
    chats: [],
    currentChatId: null,
    selectedTokens: 0,
    userDisplayName: 'Dishank Aswal',
    view: 'home' as const,
    onNavigate: vi.fn(),
    onNewChat: vi.fn(),
    onLoadChat: vi.fn(),
    onRenameChat: vi.fn(),
    onDeleteChat: vi.fn(),
    onCollapse: vi.fn(),
    onExpand: vi.fn(),
  });

  it.each([true, false])('uses the Lucide outline set, open=%s', (open) => {
    const { container } = render(<Sidebar {...sidebarProps(open)} />);
    for (const name of [
      'square-pen', 'search', 'folder-open', 'settings',
      'circle-help', 'chevrons-up-down',
    ]) {
      const icon = must(container.querySelector(`[data-icon="${name}"]`));
      expect(icon, name).toBeTruthy();
      expect(icon.getAttribute('fill')).toBe('none');
      expect(icon.getAttribute('stroke')).toBe('currentColor');
      expect(icon.getAttribute('stroke-width')).toBe('1.75');
    }
    // Theme toggle shows Sun or Moon depending on resolved theme.
    expect(
      container.querySelector('[data-icon="sun"], [data-icon="moon"]')
    ).toBeTruthy();
    const documents = screen.getByRole('button', { name: 'My documents' });
    expect(documents.querySelector('[data-icon="folder-open"]')).toBeTruthy();
    if (!open) expect(documents.dataset.tooltip).toBe('My documents');
  });

  it('keeps the composer document selector on a distinct FileText icon', () => {
    render(
      <Composer
        ref={createRef()}
        input=""
        loading={false}
        onInput={vi.fn()}
        onSend={vi.fn()}
        onStop={vi.fn()}
        files={[]}
        selectedFiles={[]}
      />
    );
    const selector = screen.getByRole('button', {
      name: 'Documents, 0 of 0 documents selected',
    });
    expect(selector.querySelector('[data-icon="file-text"]')).toBeTruthy();
    expect(selector.querySelector('[data-icon="folder-open"]')).toBeNull();
  });
});

describe('tooltip and toast theme tokens', () => {
  it('defines exact tooltip colours for both themes', () => {
    const tokens = readFileSync('src/styles/design-system.css', 'utf8');
    expect(tokens).toContain('--tooltip-background: #18181B;');
    expect(tokens).toContain('--tooltip-foreground: #FFFFFF;');
    expect(tokens).toContain('--tooltip-background: #EEEEEE;');
    expect(tokens).toContain('--tooltip-foreground: #18181B;');
    expect(tokens).toContain('--foreground: #18181B;');
    expect(tokens).toContain('--foreground: #EEEEEE;');
    expect(tokens).toContain('--icon: #71717A;');
    expect(tokens).toContain('--icon: #AAAAAA;');
    expect(tokens).toContain('--sidebar-hover: #EFEFF1;');
    expect(tokens).toContain('--sidebar-hover: #222222;');
    expect(tokens).toContain('--sidebar-accent: #E8E8EB;');
    expect(tokens).toContain('--sidebar-accent: #292929;');
  });

  it('styles toasts and copy tooltips from tooltip tokens, clear of the composer', () => {
    const workspace = readFileSync('src/styles/workspace.css', 'utf8');
    const sidebar = readFileSync('src/styles/sidebar.css', 'utf8');
    expect(workspace).toMatch(
      /\.proposed-layout \.toast \{[^}]*top: 64px;[^}]*background: var\(--tooltip-background\);[^}]*color: var\(--tooltip-foreground\);/s
    );
    expect(workspace).toMatch(
      /\.copy-feedback-btn\[data-tooltip\]::after \{[^}]*position: absolute;[^}]*background: var\(--tooltip-background\);[^}]*color: var\(--tooltip-foreground\);/s
    );
    expect(sidebar).toMatch(
      /\[data-tooltip\]::after \{[^}]*background: var\(--tooltip-background\);[^}]*color: var\(--tooltip-foreground\);/s
    );
  });
});
