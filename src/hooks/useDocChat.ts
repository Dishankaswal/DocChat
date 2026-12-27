// Chat orchestration hook: documents, history, streaming answers,
// uploads and indexing. Components receive plain state + callbacks
// and never touch Supabase or the AI client directly.
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import type {
  ChatMessage,
  ChatSummary,
  Citation,
  DocumentFile,
  ExtractionMethod,
} from '../types/domain';
import { errorMessage } from '../utils/errorMessage';
import { analyzeDocument, streamChat } from '../utils/geminiClient';
import { truncateStoredText, validateFile } from '../utils/fileValidation';
import { indexDocument } from '../utils/ragClient';
import { extractPdfText } from '../utils/pdfText';
import {
  blankCitationsForDocument,
  docChatRepository,
  fileTokenEstimate,
} from '../data/docchatRepository';
import { sanitizeAnswerCitations, stripInternalRagMarkup } from '../../shared/rag.mjs';
import { isConversationalMessage } from '../../shared/conversation.mjs';

export const GEMINI_TOKEN_LIMIT = 200000;

export type LoadStatus = 'loading' | 'ready' | 'error';

export interface ConversationLoad {
  id: string | null;
  status: LoadStatus;
}

export interface SendMessageOptions {
  regenerate?: boolean;
  retry?: boolean;
}

export interface DeltaBatcher<T> {
  push: (value: T) => void;
  flush: () => void;
  cancel: () => void;
}

export interface UseDocChatResult {
  files: DocumentFile[];
  selectedFiles: string[];
  setSelectedFiles: Dispatch<SetStateAction<string[]>>;
  messages: ChatMessage[];
  input: string;
  setInput: Dispatch<SetStateAction<string>>;
  loading: boolean;
  initialLoading: boolean;
  filesStatus: LoadStatus;
  historyStatus: LoadStatus;
  conversationLoad: ConversationLoad;
  loadedTitle: string | null;
  chats: ChatSummary[];
  currentChatId: string | null;
  uploadProgress: string;
  copiedId: string | null;
  indexedIds: string[];
  indexingId: string | null;
  toast: string;
  failedQuestion: string | null;
  selectedTokens: number;
  wouldExceedLimit: (fileId: string) => boolean;
  newChat: () => void;
  loadChat: (chatId: string) => Promise<void>;
  renameChat: (chatId: string, title: string) => Promise<void>;
  deleteChat: (chatId: string) => Promise<void>;
  toggleFileSelection: (fileId: string) => void;
  selectFiles: (ids: string[]) => string[];
  downloadFile: (file: DocumentFile) => Promise<void>;
  filesError: string;
  refreshFiles: () => Promise<void>;
  refreshChats: () => Promise<void>;
  sendMessage: (
    questionOverride?: string,
    options?: SendMessageOptions
  ) => Promise<void>;
  stopGenerating: () => void;
  regenerateLastAnswer: () => void;
  copyAnswer: (content: string, messageId: string) => Promise<boolean>;
  indexFile: (fileId: string) => Promise<void>;
  uploadFile: (file: File) => Promise<void>;
  retryFile: (file: DocumentFile) => Promise<void>;
  deleteFile: (fileId: string) => Promise<boolean>;
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    error.name === 'AbortError'
  );
}

// Boundary guard for the citations stream event: the server contract
// sends Citation[], anything else is treated as no citations, which
// matches the previous `event.citations || []` behaviour.
function isCitationArray(value: unknown): value is Citation[] {
  return Array.isArray(value);
}

let messageCounter = 0;
/** Stable client-side message id: React keys never depend on index. */
export function createMessageId(): string {
  messageCounter += 1;
  return globalThis.crypto?.randomUUID?.() || `msg-${Date.now()}-${messageCounter}`;
}

/**
 * Coalesce rapid stream deltas into one render per animation frame.
 * The text itself is never delayed beyond a frame and flush() always
 * publishes the latest snapshot synchronously (completion, stop).
 */
export function createDeltaBatcher<T>(
  publish: (value: T) => void
): DeltaBatcher<T> {
  let frame: number | ReturnType<typeof setTimeout> | null = null;
  let pending: { value: T } | null = null;
  const run = () => {
    frame = null;
    if (!pending) return;
    const { value } = pending;
    pending = null;
    publish(value);
  };
  return {
    push(value) {
      pending = { value };
      if (frame !== null) return;
      frame =
        typeof requestAnimationFrame === 'function'
          ? requestAnimationFrame(run)
          : setTimeout(run, 16);
    },
    flush() {
      if (frame !== null) {
        if (typeof frame === 'number' && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame);
        else clearTimeout(frame);
        frame = null;
      }
      run();
    },
    cancel() {
      if (frame !== null) {
        if (typeof frame === 'number' && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame);
        else clearTimeout(frame);
        frame = null;
      }
      pending = null;
    },
  };
}

export function useDocChat(userId: string, restoreDraft = false): UseDocChatResult {
  const [files, setFiles] = useState<DocumentFile[]>([]);
  const [selectedFiles, setSelectedFiles] = useState<string[]>(() => {
    if (!restoreDraft) return [];
    try {
      const stored: unknown = JSON.parse(
        sessionStorage.getItem(`docchat-draft-docs:v1:${userId}`) ?? 'null'
      );
      return Array.isArray(stored)
        ? stored.filter((id): id is string => typeof id === 'string')
        : [];
    } catch { return []; }
  });
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [filesStatus, setFilesStatus] = useState<LoadStatus>('loading');
  const [historyStatus, setHistoryStatus] = useState<LoadStatus>('loading');
  const [conversationLoad, setConversationLoad] = useState<ConversationLoad>({
    id: null,
    status: 'ready',
  });
  const initialLoading = filesStatus === 'loading' || historyStatus === 'loading';
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [loadedTitle, setLoadedTitle] = useState<string | null>(null);
  const [currentChatId, setCurrentChatId] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [indexedIds, setIndexedIds] = useState<string[]>([]);
  const [indexingId, setIndexingId] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const [filesError, setFilesError] = useState('');
  const [failedQuestion, setFailedQuestion] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  // Incremented whenever the visible conversation is replaced, so a
  // stream belonging to the previous chat can never write into it.
  const generationRef = useRef(0);
  const savingRef = useRef(false);
  const pendingSaveRef = useRef(false);
  const lastSavedSignatureRef = useRef('');
  const [saveTick, setSaveTick] = useState(0);
  // Latest-request guards: a slow earlier refresh must never
  // overwrite a newer files/history result (rename, delete, retry).
  const filesRequestRef = useRef(0);
  const chatsRequestRef = useRef(0);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (copiedTimerRef.current) if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    },
    []
  );

  const showToast = useCallback((text: string) => {
    setToast(text);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), 3500);
  }, []);

  const selectedTokens = files
    .filter((file) => selectedFiles.includes(file.id))
    .reduce((sum, file) => sum + fileTokenEstimate(file), 0);

  const wouldExceedLimit = useCallback(
    (fileId: string) => {
      const file = files.find((f) => f.id === fileId);
      if (!file) return false;
      return selectedTokens + fileTokenEstimate(file) > GEMINI_TOKEN_LIMIT;
    },
    [files, selectedTokens]
  );

  const refreshFiles = useCallback(async () => {
    const request = ++filesRequestRef.current;
    try {
      const data = await docChatRepository.fetchFiles(userId);
      if (request !== filesRequestRef.current) return;
      setFiles(data);
      setFilesError('');
      setFilesStatus('ready');
      setIndexedIds(data.filter((f) => f.indexed_at).map((f) => f.id));
      setSelectedFiles((prev) => prev.filter((id) => data.some((f) => f.id === id)));
    } catch {
      if (request !== filesRequestRef.current) return;
      setFilesStatus('error');
      setFilesError('Could not load your documents. Please try again.');
      showToast('Could not load your documents. Please refresh.');
    }
  }, [userId, showToast]);

  const refreshChats = useCallback(async () => {
    const request = ++chatsRequestRef.current;
    try {
      const data = await docChatRepository.fetchChats(userId);
      if (request !== chatsRequestRef.current) return;
      setChats(data);
      setHistoryStatus('ready');
    } catch {
      if (request !== chatsRequestRef.current) return;
      setHistoryStatus('error');
      showToast('Could not load chat history. Please refresh.');
    }
  }, [userId, showToast]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refreshFiles();
    void refreshChats();
  }, [refreshFiles, refreshChats]);

  const cancelActiveStream = useCallback(() => {
    generationRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
  }, []);

  const newChat = useCallback(() => {
    cancelActiveStream();
    setInput('');
    setMessages([]);
    setSelectedFiles([]);
    setCurrentChatId(null);
    setLoadedTitle(null);
    setConversationLoad({ id: null, status: 'ready' });
    setFailedQuestion(null);
  }, [cancelActiveStream]);

  // Auto-save after each completed turn. The repository replace is
  // atomic, so re-saving can never duplicate history. A signature
  // guard stops opening a chat from re-saving it (and bumping it to
  // the top of the sidebar); changes during a save queue one more.
  useEffect(() => {
    if (messages.length === 0 || loading || conversationLoad.status !== 'ready') return;
    if (messages.some((m) => m.status === 'pending' || m.status === 'streaming')) return;
    const signature = JSON.stringify({ currentChatId, messages, selectedFiles });
    if (signature === lastSavedSignatureRef.current) return;
    if (savingRef.current) { pendingSaveRef.current = true; return; }
    savingRef.current = true;
    const generation = generationRef.current;
    docChatRepository
      .saveChat({ userId, chatId: currentChatId, messages, selectedFiles })
      .then((chatId) => {
        if (generation !== generationRef.current) return;
        lastSavedSignatureRef.current = JSON.stringify({ currentChatId: chatId, messages, selectedFiles });
        if (chatId !== currentChatId) setCurrentChatId(chatId);
        refreshChats();
      })
      .catch((error: unknown) =>
        showToast(`Could not save chat: ${errorMessage(error)}`)
      )
      .finally(() => {
        savingRef.current = false;
        if (pendingSaveRef.current) {
          pendingSaveRef.current = false;
          setSaveTick((t) => t + 1);
        }
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, loading, selectedFiles, saveTick, conversationLoad.status]);

  const loadChat = useCallback(
    async (chatId: string) => {
      cancelActiveStream();
      const generation = generationRef.current;
      setConversationLoad({ id: chatId, status: 'loading' });
      setCurrentChatId(null);
      setLoadedTitle(null);
      setMessages([]);
      setSelectedFiles([]);
      setInput('');
      setFailedQuestion(null);
      try {
        const loaded = await docChatRepository.loadChat(chatId, userId);
        if (generation !== generationRef.current) return;
        setMessages(
          loaded.messages.map((msg, index) => ({
            ...msg,
            id: msg.id || `${chatId}:${index}`,
            status: 'complete',
          }))
        );
        setSelectedFiles(loaded.selectedFiles);
        setCurrentChatId(chatId);
        setLoadedTitle(loaded.title || null);
        setConversationLoad({ id: chatId, status: 'ready' });
        lastSavedSignatureRef.current = JSON.stringify({
          currentChatId: chatId,
          messages: loaded.messages.map((msg, index) => ({
            ...msg, id: msg.id || `${chatId}:${index}`, status: 'complete',
          })),
          selectedFiles: loaded.selectedFiles,
        });
      } catch (error) {
        if (generation !== generationRef.current) return;
        setConversationLoad({ id: chatId, status: 'error' });
        showToast(`Could not load chat: ${errorMessage(error)}`);
      }
    },
    [showToast, cancelActiveStream, userId]
  );

  const deleteChat = useCallback(
    async (chatId: string) => {
      try {
        await docChatRepository.deleteChat(chatId);
        if (currentChatId === chatId) newChat();
        refreshChats();
      } catch (error) {
        showToast(`Could not delete chat: ${errorMessage(error)}`);
      }
    },
    [currentChatId, newChat, refreshChats, showToast]
  );

  const renameChat = useCallback(
    async (chatId: string, title: string) => {
      const clean = title.trim().slice(0, 120);
      if (!clean) return;
      if (chatId === currentChatId) setLoadedTitle(clean);
      setChats((prev) =>
        prev.map((chat) => (chat.id === chatId ? { ...chat, title: clean } : chat))
      );
      try {
        await docChatRepository.renameChat(chatId, clean);
      } catch (error) {
        showToast(`Could not rename chat: ${errorMessage(error)}`);
        refreshChats();
      }
    },
    [refreshChats, showToast, currentChatId]
  );

  const toggleFileSelection = useCallback(
    (fileId: string) => {
      if (selectedFiles.includes(fileId)) {
        setSelectedFiles((prev) => prev.filter((id) => id !== fileId));
        return;
      }
      const target = files.find((f) => f.id === fileId);
      if (target && ['failed', 'processing'].includes(target.ingestion_status)) {
        showToast('That document is not ready yet. Retry it from My Documents first.');
        return;
      }
      if (wouldExceedLimit(fileId)) {
        showToast(
          `Selecting that file would exceed the ${GEMINI_TOKEN_LIMIT.toLocaleString()} token limit.`
        );
        return;
      }
      setSelectedFiles((prev) => [...prev, fileId]);
    },
    [selectedFiles, wouldExceedLimit, showToast, files]
  );

  const selectFiles = useCallback(
    (ids: string[]) => {
      const next: string[] = [];
      let tokens = 0;
      let skipped = 0;
      for (const id of ids) {
        const file = files.find((f) => f.id === id);
        if (!file || ['failed', 'processing'].includes(file.ingestion_status)) continue;
        const cost = fileTokenEstimate(file);
        if (tokens + cost > GEMINI_TOKEN_LIMIT) { skipped += 1; continue; }
        tokens += cost;
        next.push(id);
      }
      setSelectedFiles(next);
      if (skipped) showToast(`${skipped} document${skipped === 1 ? '' : 's'} not selected: the ${GEMINI_TOKEN_LIMIT.toLocaleString()} token limit would be exceeded.`);
      return next;
    },
    [files, showToast]
  );

  const downloadFile = useCallback(async (file: DocumentFile) => {
    if (!file.storage_path) { showToast('No stored original for this document.'); return; }
    try {
      const blob = await docChatRepository.downloadOriginal(file.storage_path);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url; link.download = file.file_name; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      showToast(`Could not download document: ${errorMessage(error)}`);
    }
  }, [showToast]);

  const sendMessage = useCallback(
    async (
      questionOverride?: string,
      { regenerate = false, retry = false }: SendMessageOptions = {}
    ) => {
      const question = (questionOverride ?? input).trim();
      if (!question || loading) return;
      // Retry reuses the user turn already on screen (the failed
      // attempt added it), so it must never append a duplicate.
      const lastUserIndex = messages.map((m) => m.role).lastIndexOf('user');
      const reuseTurn =
        (retry || regenerate) &&
        lastUserIndex >= 0 &&
        messages[lastUserIndex].content === question;
      const historySource = reuseTurn
        ? messages.slice(0, lastUserIndex)
        : regenerate
          ? messages.slice(0, -2)
          : messages;
      const history = historySource
        .filter((msg) => msg.content?.trim())
        .slice(-10)
        .map((msg) => ({ role: msg.role, text: (msg.role === 'assistant' ? stripInternalRagMarkup(msg.content) : msg.content).slice(0, 2000) }));

      // Show the question and a pending assistant placeholder in the
      // same render, so waiting, streaming and completion are one
      // stable message that only ever gains content.
      const assistantId = createMessageId();
      const placeholder: ChatMessage = {
        id: assistantId,
        role: 'assistant',
        content: '',
        citations: [],
        status: 'pending',
        // Conversational messages skip retrieval server-side, so
        // the pending state must not imply document analysis.
        ...(isConversationalMessage(question)
          ? { retrieval: { mode: 'conversation', count: 0 } }
          : {}),
      };
      if (reuseTurn) {
        setMessages((prev) => [...prev.slice(0, lastUserIndex + 1), placeholder]);
      } else if (!regenerate) {
        setMessages((prev) => [
          ...prev,
          { id: createMessageId(), role: 'user', content: question, status: 'complete' },
          placeholder,
        ]);
        setInput('');
      } else {
        setMessages((prev) => [...prev.slice(0, -1), placeholder]);
      }
      setFailedQuestion(null);
      setLoading(true);
      const controller = new AbortController();
      abortRef.current = controller;
      const generation = generationRef.current;
      const isCurrent = () => generationRef.current === generation;
      const updateAssistant = (patch: Partial<ChatMessage>) => {
        if (!isCurrent()) return;
        setMessages((prev) =>
          prev.map((msg) => (msg.id === assistantId ? { ...msg, ...patch } : msg))
        );
      };

      // The server retrieves, builds the grounded prompt with a system
      // instruction, and streams citations first, then answer deltas.
      let citations: Citation[] = [];
      let fullText = '';
      const batcher = createDeltaBatcher<string>((snapshot) => {
        updateAssistant({
          content: sanitizeAnswerCitations(stripInternalRagMarkup(snapshot), citations),
          citations,
          status: 'streaming',
        });
      });
      try {
        for await (const event of streamChat(
          { question, documentIds: selectedFiles, history },
          { signal: controller.signal }
        )) {
          if (!isCurrent()) break;
          if (event.type === 'citations') {
            const rawCitations =
              'citations' in event ? event.citations : undefined;
            citations = isCitationArray(rawCitations) ? rawCitations : [];
            const rawMode = 'mode' in event ? event.mode : undefined;
            updateAssistant({
              citations,
              retrieval: {
                mode: (typeof rawMode === 'string' && rawMode) || null,
                count: citations.length,
              },
            });
          } else if (
            event.type === 'delta' &&
            'text' in event &&
            typeof event.text === 'string' &&
            event.text
          ) {
            fullText += event.text;
            batcher.push(fullText);
          }
        }
        if (!isCurrent()) return;
        batcher.flush();
        if (!fullText.trim()) throw new Error('The AI returned an empty answer.');
        updateAssistant({
          content: sanitizeAnswerCitations(stripInternalRagMarkup(fullText), citations),
          citations,
          status: 'complete',
        });
      } catch (error) {
        if (!isCurrent()) return;
        batcher.flush();
        const stopped = isAbortError(error);
        if (!fullText.trim()) {
          // Never save an empty bubble or error text as a chat turn.
          setMessages((prev) => prev.filter((msg) => msg.id !== assistantId));
        } else {
          // Keep the partial answer, clearly finished, so it can be
          // read, copied or regenerated instead of vanishing.
          updateAssistant({
            content: sanitizeAnswerCitations(stripInternalRagMarkup(fullText), citations),
            citations,
            status: stopped ? 'stopped' : 'interrupted',
          });
        }
        showToast(
          stopped ? 'Stopped.' : `AI request failed: ${errorMessage(error)}`
        );
        if (!stopped) setFailedQuestion(question);
      } finally {
        batcher.cancel();
        if (abortRef.current === controller) abortRef.current = null;
        if (isCurrent()) setLoading(false);
      }
    },
    [input, loading, messages, selectedFiles, showToast]
  );

  const stopGenerating = useCallback(() => abortRef.current?.abort(), []);

  const regenerateLastAnswer = useCallback(() => {
    const lastUser = [...messages].reverse().find((msg) => msg.role === 'user');
    if (lastUser && !loading) sendMessage(lastUser.content, { regenerate: true });
  }, [messages, loading, sendMessage]);

  const copyAnswer = useCallback(
    async (content: string, messageId: string) => {
      try {
        await navigator.clipboard.writeText(content);
        setCopiedId(messageId);
        if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = setTimeout(() => setCopiedId(null), 2000);
        return true;
      } catch {
        setCopiedId(null);
        showToast('Could not copy the answer');
        return false;
      }
    },
    [showToast]
  );

  const indexFile = useCallback(
    async (fileId: string) => {
      setIndexingId(fileId);
      const result = await indexDocument(fileId);
      setIndexingId(null);
      if (result.indexed) {
        setIndexedIds((prev) => [...new Set([...prev, fileId])]);
        setFiles((prev) =>
          prev.map((f) =>
            f.id === fileId
              ? {
                  ...f,
                  indexed_at: result.indexedAt || new Date().toISOString(),
                  index_truncated: Boolean(result.truncated),
                  chunk_count: result.chunks ?? f.chunk_count,
                }
              : f
          )
        );
        setUploadProgress(
          result.truncated
            ? `✓ Indexed first ${result.chunks} sections (document truncated for search)`
            : `✓ Indexed ${result.chunks} sections for semantic search`
        );
      } else if (result.reason === 'rag_not_configured') {
        setUploadProgress('Semantic search is not enabled yet; local search still works.');
      } else {
        setUploadProgress('Indexing unavailable right now; local search still works.');
      }
      setTimeout(() => setUploadProgress(''), 4000);
    },
    []
  );

  // Returns { text, method }: verbatim for text files and PDFs with
  // a text layer (citations quote the document itself), ai only for
  // images and scanned PDFs, labelled AI-extracted in the UI.
  const analyzeFile = useCallback(
    async (file: File): Promise<{ text: string; method: ExtractionMethod }> => {
      if (file.type === 'application/pdf') {
        try {
          const verbatim = await extractPdfText(file);
          if (verbatim) return { text: verbatim, method: 'verbatim' };
        } catch { /* fall through to AI extraction */ }
      }
      if (file.type.startsWith('image/') || file.type === 'application/pdf') {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () =>
            resolve(typeof reader.result === 'string' ? reader.result : '');
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
        const text = await analyzeDocument({
          fileName: file.name, mimeType: file.type,
          inlineData: dataUrl.split(',')[1] ?? '',
        });
        return { text, method: 'ai' };
      }
      return { text: await file.text(), method: 'verbatim' };
    },
    []
  );

  const uploadFile = useCallback(
    async (file: File) => {
      const validation = validateFile(file);
      if (!validation.ok) {
        setUploadProgress('✗ ' + validation.error);
        setTimeout(() => setUploadProgress(''), 4000);
        return;
      }
      setUploadProgress('Processing file...');
      // Store the original first (private bucket, owner folder) so a
      // failed extraction can be retried without re-uploading. Null
      // when Storage is not configured yet; ingestion still proceeds.
      let storagePath: string | null = null;
      try {
        storagePath = await docChatRepository.uploadOriginal(userId, file);
      } catch {
        showToast('Could not store the original file. Continuing without a preview copy.');
      }
      try {
        setUploadProgress('Analyzing with AI...');
        const { text: analysis, method: extractionMethod } = await analyzeFile(file);
        let inserted;
        try {
          inserted = await docChatRepository.insertDocument({
            userId, file, storagePath, status: 'ready',
            extractedInfo: truncateStoredText(analysis), extractionMethod,
          });
        } catch (insertError) {
          // No row will ever reference this original: remove it
          // instead of orphaning it in storage.
          if (storagePath) await docChatRepository.removeOriginal(storagePath).catch(() => {});
          throw insertError;
        }
        if (inserted?.id) {
          const result = await indexDocument(inserted.id);
          if (result.indexed) {
            setIndexedIds((prev) => [...new Set([...prev, inserted.id])]);
            if (result.truncated) {
              showToast('Large document: only the first sections were indexed for search.');
            }
          }
        }
        setUploadProgress('✓ File uploaded successfully!');
        setTimeout(() => setUploadProgress(''), 2000);
        refreshFiles();
      } catch (error) {
        // Keep a failed row (with the stored original) so the user
        // can retry from the sidebar instead of losing the upload.
        if (storagePath) {
          const kept = await docChatRepository.insertDocument({
            userId, file, storagePath, status: 'failed',
            extractedInfo: '', ingestionError: errorMessage(error).slice(0, 300) || 'Extraction failed',
          }).then(() => true).catch(() => false);
          if (!kept) await docChatRepository.removeOriginal(storagePath).catch(() => {});
          refreshFiles();
          setUploadProgress('✗ Extraction failed. Use Retry beside the document.');
        } else {
          setUploadProgress('✗ Error: ' + errorMessage(error));
        }
        setTimeout(() => setUploadProgress(''), 4000);
      }
    },
    [userId, refreshFiles, showToast, analyzeFile]
  );

  const retryFile = useCallback(
    async (file: DocumentFile) => {
      if (!file.storage_path) {
        showToast('No stored original for this document; please upload it again.');
        return;
      }
      setUploadProgress(`Retrying ${file.file_name}...`);
      try {
        await docChatRepository.updateDocumentIngestion(file.id, { status: 'processing' });
        const blob = await docChatRepository.downloadOriginal(file.storage_path);
        const original = new File([blob], file.file_name, { type: file.file_type });
        const { text: analysis, method: extractionMethod } = await analyzeFile(original);
        await docChatRepository.updateDocumentIngestion(file.id, {
          extractedInfo: truncateStoredText(analysis), status: 'ready', extractionMethod,
        });
        const result = await indexDocument(file.id);
        if (result.indexed)
          setIndexedIds((prev) => [...new Set([...prev, file.id])]);
        setUploadProgress('✓ Document ready');
        refreshFiles();
      } catch (error) {
        await docChatRepository.updateDocumentIngestion(file.id, {
          status: 'failed', error: errorMessage(error).slice(0, 300) || 'Retry failed',
        }).catch(() => {});
        setUploadProgress('✗ Retry failed: ' + errorMessage(error));
        refreshFiles();
      }
      setTimeout(() => setUploadProgress(''), 4000);
    },
    [analyzeFile, refreshFiles, showToast]
  );

  const deleteFile = useCallback(
    async (fileId: string) => {
      try {
        const target = files.find((f) => f.id === fileId);
        await docChatRepository.deleteDocument(
          userId,
          fileId,
          target?.storage_path ?? null
        );
        setSelectedFiles((prev) => prev.filter((id) => id !== fileId));
        setMessages((prev) => blankCitationsForDocument(prev, fileId));
        setFiles((prev) => prev.filter((f) => f.id !== fileId));
        showToast('Document deleted');
        refreshFiles();
        return true;
      } catch (error) {
        showToast(`Could not delete document: ${errorMessage(error)}`);
        return false;
      }
    },
    [userId, refreshFiles, showToast, files]
  );

  return {
    files,
    selectedFiles,
    setSelectedFiles,
    messages,
    input,
    setInput,
    loading,
    initialLoading,
    filesStatus,
    historyStatus,
    conversationLoad,
    loadedTitle,
    chats,
    currentChatId,
    uploadProgress,
    copiedId,
    indexedIds,
    indexingId,
    toast,
    failedQuestion,
    selectedTokens,
    wouldExceedLimit,
    newChat,
    loadChat,
    renameChat,
    deleteChat,
    toggleFileSelection,
    selectFiles,
    downloadFile,
    filesError,
    refreshFiles,
    refreshChats,
    sendMessage,
    stopGenerating,
    regenerateLastAnswer,
    copyAnswer,
    indexFile,
    uploadFile,
    retryFile,
    deleteFile,
  };
}
