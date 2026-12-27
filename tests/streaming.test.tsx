// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import MessageList from '../src/components/chat/MessageList.tsx';
import { must } from './helpers/dom.ts';

const streamChat = vi.fn();
vi.mock('../src/utils/geminiClient.ts', () => ({
  streamChat: (...args: unknown[]) => streamChat(...args),
  analyzeDocument: vi.fn(async () => ''),
}));
vi.mock('../src/data/docchatRepository.ts', () => ({
  blankCitationsForDocument: <T,>(messages: T) => messages,
  fileTokenEstimate: () => 0,
  docChatRepository: {
    fetchFiles: vi.fn(async () => []),
    fetchChats: vi.fn(async () => []),
    saveChat: vi.fn(async () => 'chat-1'),
    loadChat: vi.fn(async () => ({
      messages: [
        { role: 'user' as const, content: 'Old question' },
        { role: 'assistant' as const, content: 'Old answer', citations: [] },
      ],
      selectedFiles: [],
    })),
    deleteChat: vi.fn(async () => {}),
    renameChat: vi.fn(async () => {}),
  },
}));
vi.mock('../src/utils/ragClient.ts', () => ({
  indexDocument: vi.fn(async () => ({ indexed: false })),
}));

const { createDeltaBatcher, useDocChat } = await import('../src/hooks/useDocChat.ts');

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('delta batching', () => {
  it('coalesces a burst of chunks into one publish per frame', () => {
    const publish = vi.fn();
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    const batcher = createDeltaBatcher(publish);
    batcher.push('a');
    batcher.push('ab');
    batcher.push('abc');
    expect(publish).not.toHaveBeenCalled();
    expect(frames).toHaveLength(1);
    must(frames[0])(0);
    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledWith('abc');
    vi.unstubAllGlobals();
  });

  it('flush publishes synchronously and cancel drops pending text', () => {
    const publish = vi.fn();
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    const batcher = createDeltaBatcher(publish);
    batcher.push('final');
    batcher.flush();
    expect(publish).toHaveBeenCalledWith('final');
    batcher.push('dropped');
    batcher.cancel();
    batcher.flush();
    expect(publish).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});

function deferredStream(events: Array<Error | { type: string; [key: string]: unknown }>, delay = 5) {
  // Yields events one macrotask apart, like a slow network stream,
  // and honours the abort signal between chunks.
  return async function* (_payload: unknown, { signal }: { signal?: AbortSignal } = {}) {
    for (const event of events) {
      await new Promise((resolve) => setTimeout(resolve, delay));
      if (signal?.aborted) {
        const error = new Error('aborted');
        error.name = 'AbortError';
        throw error;
      }
      if (event instanceof Error) throw event;
      yield event;
    }
  };
}

describe('useDocChat streaming', () => {
  it('shows the question and pending placeholder immediately, then streams into the same message', async () => {
    streamChat.mockImplementation(
      deferredStream([
        { type: 'citations', mode: 'semantic', citations: [{ chunkIndex: 0, similarity: 0.9,  citation: 1, documentId: 'f1', fileName: 'a.pdf', content: 'x' }] },
        { type: 'delta', text: 'Hello ' },
        { type: 'delta', text: 'world [1]' },
        { type: 'done' },
      ])
    );
    const { result } = renderHook(() => useDocChat('user-1'));
    await waitFor(() => expect(result.current.initialLoading).toBe(false));

    let sendPromise: Promise<void> | undefined;
    act(() => {
      sendPromise = result.current.sendMessage('What is this?');
    });
    // Same render: user message plus one pending assistant placeholder.
    expect(result.current.messages).toHaveLength(2);
    expect(result.current.messages[0]).toMatchObject({ role: 'user' as const, content: 'What is this?' });
    expect(result.current.messages[1]).toMatchObject({ role: 'assistant' as const, content: '', status: 'pending' as const });
    const assistantId = result.current.messages[1].id;
    expect(assistantId).toBeTruthy();
    expect(result.current.loading).toBe(true);

    await act(async () => { await sendPromise; });
    expect(result.current.messages).toHaveLength(2);
    expect(result.current.messages[1].id).toBe(assistantId);
    expect(result.current.messages[1]).toMatchObject({
      content: 'Hello world [1]',
      status: 'complete',
    });
    expect(result.current.messages[1].citations).toHaveLength(1);
    expect(result.current.loading).toBe(false);
  });

  it('keeps a partial answer when generation is stopped', async () => {
    streamChat.mockImplementation(
      deferredStream([
        { type: 'citations', mode: 'none', citations: [] },
        { type: 'delta', text: 'Partial answer' },
        { type: 'delta', text: ' that never arrives' },
        { type: 'delta', text: ' or this' },
      ], 40)
    );
    const { result } = renderHook(() => useDocChat('user-1'));
    await waitFor(() => expect(result.current.initialLoading).toBe(false));
    let sendPromise: Promise<void> | undefined;
    act(() => { sendPromise = result.current.sendMessage('Hi'); });
    await waitFor(() =>
      expect(result.current.messages[1]?.content).toContain('Partial answer')
    );
    act(() => result.current.stopGenerating());
    await act(async () => { await sendPromise; });
    expect(result.current.messages[1].status).toBe('stopped');
    expect(result.current.messages[1].content).toContain('Partial answer');
    expect(result.current.loading).toBe(false);
  });

  it('removes the placeholder and offers retry when the request fails before any text', async () => {
    streamChat.mockImplementation(
      deferredStream([new Error('network down')])
    );
    const { result } = renderHook(() => useDocChat('user-1'));
    await waitFor(() => expect(result.current.initialLoading).toBe(false));
    await act(async () => { await result.current.sendMessage('Hi'); });
    expect(result.current.messages).toHaveLength(1);
    expect(result.current.messages[0].role).toBe('user');
    expect(result.current.failedQuestion).toBe('Hi');
    expect(result.current.loading).toBe(false);
  });

  it('switching conversations aborts the stream without writing into the new chat', async () => {
    streamChat.mockImplementation(
      deferredStream([
        { type: 'citations', mode: 'none', citations: [] },
        { type: 'delta', text: 'Streaming…' },
        { type: 'delta', text: ' more' },
        { type: 'delta', text: ' even more' },
      ])
    );
    const { result } = renderHook(() => useDocChat('user-1'));
    await waitFor(() => expect(result.current.initialLoading).toBe(false));
    let sendPromise: Promise<void> | undefined;
    act(() => { sendPromise = result.current.sendMessage('Hi'); });
    await waitFor(() =>
      expect(result.current.messages[1]?.content).toContain('Streaming')
    );
    await act(async () => { await result.current.loadChat('chat-9'); });
    await act(async () => { await sendPromise; });
    expect(result.current.messages.map((m) => m.content)).toEqual([
      'Old question',
      'Old answer',
    ]);
    expect(result.current.messages[0].id).toBe('chat-9:0');
    expect(result.current.loading).toBe(false);
    expect(result.current.toast).toBe('');
  });
});

const listProps = {
  loading: false,
  copiedId: null,
  onSendPrompt: vi.fn(),
  onCopy: vi.fn(),
  onRegenerate: vi.fn(),
  onOpenCitation: vi.fn(),
};

describe('MessageList streaming states', () => {
  it('shows a subtle pending indicator, then reserves actions while streaming', () => {
    const messages = [
      { id: 'u1', role: 'user' as const, content: 'Question' },
      { id: 'a1', role: 'assistant' as const, content: '', citations: [], status: 'pending' as const },
    ];
    const { rerender } = render(
      <MessageList {...listProps} loading messages={messages} />
    );
    expect(screen.getByText('Waiting for response')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Copy answer' })).toBeNull();

    rerender(
      <MessageList
        {...listProps}
        loading
        messages={[
          messages[0],
          { ...messages[1], content: 'Streaming **answer**', status: 'streaming' as const },
        ]}
      />
    );
    expect(screen.queryByText('Waiting for response')).toBeNull();
    expect(screen.getByText('answer')).toBeTruthy();
    // Action row height is reserved, buttons appear on completion.
    expect(document.querySelector('.message-actions-reserved')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Copy answer' })).toBeNull();

    rerender(
      <MessageList
        {...listProps}
        messages={[
          messages[0],
          { ...messages[1], content: 'Streaming **answer**', status: 'complete' as const },
        ]}
      />
    );
    expect(screen.getByRole('button', { name: 'Copy answer' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Regenerate answer' })).toBeTruthy();
  });

  it('manual scroll up detaches, shows scroll-to-latest, and streaming does not force back down', () => {
    const scrollTo = vi.fn();
    const messages = [
      { id: 'u1', role: 'user' as const, content: 'Question' },
      { id: 'a1', role: 'assistant' as const, content: 'Answer', citations: [], status: 'streaming' as const },
    ];
    const { rerender, container } = render(
      <div className="chat-messages-area">
        <MessageList {...listProps} loading messages={messages} />
      </div>
    );
    const scroller = must(container.querySelector('.chat-messages-area'));
    Object.defineProperties(scroller, {
      scrollHeight: { value: 2000, configurable: true },
      clientHeight: { value: 600, configurable: true },
      scrollTop: { value: 100, writable: true, configurable: true },
      scrollTo: { value: scrollTo, configurable: true },
    });
    fireEvent.wheel(scroller);
    fireEvent.scroll(scroller);
    expect(screen.getByRole('button', { name: 'Scroll to latest message' })).toBeTruthy();

    scrollTo.mockClear();
    rerender(
      <div className="chat-messages-area">
        <MessageList
          {...listProps}
          loading
          messages={[must(messages[0]), { ...messages[1], content: 'Answer grows longer' }]}
        />
      </div>
    );
    expect(scroller.scrollTop).toBe(100);
    expect(scrollTo).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Scroll to latest message' }));
    expect(scrollTo).toHaveBeenCalledWith(
      expect.objectContaining({ top: 2000 })
    );
  });
});
