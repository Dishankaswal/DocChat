// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useDocChat } from '../src/hooks/useDocChat';
import type { ChatSummary, DocumentFile } from '../src/types/domain.ts';
import type { LoadChatResult } from '../src/data/docchatRepository.ts';
const repo = vi.hoisted(() => ({
  fetchFiles: vi.fn(async (): Promise<DocumentFile[]> => []),
  fetchChats: vi.fn(async (): Promise<ChatSummary[]> => []),
  loadChat: vi.fn(async (): Promise<LoadChatResult> => ({ messages: [], selectedFiles: [] })),
  saveChat: vi.fn(async () => 'saved'),
}));
vi.mock('../src/data/docchatRepository.ts', () => ({
  docChatRepository: repo, fileTokenEstimate: () => 0,
  blankCitationsForDocument: <T,>(messages: T) => messages,
}));
vi.mock('../src/utils/geminiClient.ts', () => ({ streamChat: vi.fn(), analyzeDocument: vi.fn() }));
vi.mock('../src/utils/ragClient.ts', () => ({ indexDocument: vi.fn() }));
afterEach(() => { cleanup(); vi.clearAllMocks(); sessionStorage.clear(); });
function deferred<T>() {
  let resolve: ((value: T) => void) | undefined;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve: (value: T) => resolve?.(value) };
}
it('keeps loading separate from empty, ignores obsolete responses and never resaves loaded messages', async () => {
  const first = deferred<LoadChatResult>();
  const second = deferred<LoadChatResult>();
  repo.loadChat.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const { result } = renderHook(() => useDocChat('user-a'));
  await waitFor(() => expect(result.current.initialLoading).toBe(false));
  let a: Promise<void> | undefined;
  let b: Promise<void> | undefined;
  act(() => { a = result.current.loadChat('old'); });
  expect(result.current.conversationLoad).toEqual({ id: 'old', status: 'loading' });
  act(() => { b = result.current.loadChat('new'); });
  await act(async () => { second.resolve({ messages: [{ role: 'user' as const, content: 'New' }], selectedFiles: [] }); await b; });
  await act(async () => { first.resolve({ messages: [{ role: 'user' as const, content: 'Old' }], selectedFiles: [] }); await a; });
  expect(result.current.currentChatId).toBe('new');
  expect(result.current.messages[0].content).toBe('New');
  expect(repo.loadChat).toHaveBeenCalledWith('new', 'user-a');
  expect(repo.saveChat).not.toHaveBeenCalled();
});
it('reports errors separately and retries the same conversation', async () => {
  repo.loadChat.mockRejectedValueOnce(new Error('Unavailable')).mockResolvedValueOnce({ messages: [], selectedFiles: [] });
  const { result } = renderHook(() => useDocChat('user-a'));
  await act(async () => { await result.current.loadChat('chat'); });
  expect(result.current.conversationLoad).toEqual({ id: 'chat', status: 'error' });
  await act(async () => { await result.current.loadChat('chat'); });
  expect(result.current.conversationLoad).toEqual({ id: 'chat', status: 'ready' });
  expect(result.current.currentChatId).toBe('chat');
});
it('restores draft selection only for the authenticated user and validates against available documents', async () => {
  sessionStorage.setItem('docchat-draft-docs:v1:user-a', JSON.stringify(['a', 'deleted']));
  repo.fetchFiles.mockResolvedValueOnce([{ id: 'a' } as DocumentFile]);
  const first = renderHook(() => useDocChat('user-a', true));
  await waitFor(() => expect(first.result.current.filesStatus).toBe('ready'));
  expect(first.result.current.selectedFiles).toEqual(['a']);
  first.unmount();
  const second = renderHook(() => useDocChat('user-b', true));
  await waitFor(() => expect(second.result.current.filesStatus).toBe('ready'));
  expect(second.result.current.selectedFiles).toEqual([]);
});
it('ignores a slow earlier history refresh that resolves after a newer one', async () => {
  const slow = deferred<ChatSummary[]>();
  const fast = deferred<ChatSummary[]>();
  const { result } = renderHook(() => useDocChat('user-a'));
  await waitFor(() => expect(result.current.initialLoading).toBe(false));
  repo.fetchChats.mockReturnValueOnce(slow.promise).mockReturnValueOnce(fast.promise);
  let first: Promise<void> | undefined;
  let second: Promise<void> | undefined;
  act(() => { first = result.current.refreshChats(); });
  act(() => { second = result.current.refreshChats(); });
  await act(async () => {
    fast.resolve([{ id: 'new', title: 'Newer list', updated_at: null }]);
    await second;
  });
  await act(async () => {
    slow.resolve([{ id: 'old', title: 'Stale list', updated_at: null }]);
    await first;
  });
  expect(result.current.chats.map((c) => c.id)).toEqual(['new']);
  expect(result.current.historyStatus).toBe('ready');
});
