// Rendering shell for the signed-in chat. State and side effects
// live in useDocChat; Supabase queries live in the data layer.
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useDocChat, type ConversationLoad, type LoadStatus } from '../hooks/useDocChat';
import type { DocumentFile } from '../types/domain';
import type { AvatarChange } from '../utils/avatar';
import type { AppView, Route } from '../types/routes';
import type { MessageCitation } from './chat/MessageList';
import type { ViewerCitation } from './chat/DocumentViewer';
import type { SidebarChat } from './chat/Sidebar';
import Sidebar from './chat/Sidebar';
import MessageList from './chat/MessageList';
import Composer from './chat/Composer';
import DocumentViewer from './chat/DocumentViewer';
import HelpCentre from './chat/HelpCentre';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import SettingsPage from './chat/SettingsPage';
import DocumentsPage from './chat/DocumentsPage';
import { appViewPath, chatPath } from '../utils/navigation';

export const SIDEBAR_DEFAULT_WIDTH = 236;
export const SIDEBAR_MIN_WIDTH = 218;
export const SIDEBAR_MAX_WIDTH = 360;

export function sidebarMaxWidth(viewportWidth: number = window.innerWidth): number {
  // Keep a usable workspace beside the sidebar on narrower desktops.
  return Math.max(SIDEBAR_MIN_WIDTH, Math.min(SIDEBAR_MAX_WIDTH, viewportWidth - 480));
}

/**
 * Conversation status for the current route, derived during render
 * so a route change can never paint the wrong state for a frame:
 * an existing-chat URL is loading until that exact chat is ready
 * (never the welcome screen, never the previous chat), and going
 * back to /app from a route-loaded chat is loading until the
 * effect clears it (never a stale flash of the previous chat). A
 * freshly saved chat on /app (not yet route-loaded) stays ready.
 */
export interface ConversationStatusInput {
  routeChatId: string | null;
  currentChatId: string | null;
  conversationLoad: ConversationLoad | null | undefined;
  loadedRouteChatId: string | null;
}

export function conversationStatusFor({
  routeChatId,
  currentChatId,
  conversationLoad,
  loadedRouteChatId,
}: ConversationStatusInput): LoadStatus {
  if (routeChatId) {
    if (conversationLoad?.id === routeChatId && conversationLoad.status === 'error') {
      return 'error';
    }
    return currentChatId === routeChatId && conversationLoad?.status !== 'loading'
      ? 'ready'
      : 'loading';
  }
  if (currentChatId && loadedRouteChatId === currentChatId) return 'loading';
  return 'ready';
}

export function clampSidebarWidth(width: number | string, viewportWidth: number = window.innerWidth): number {
  const value = Number(width);
  if (!Number.isFinite(value)) return SIDEBAR_DEFAULT_WIDTH;
  return Math.round(Math.max(SIDEBAR_MIN_WIDTH, Math.min(sidebarMaxWidth(viewportWidth), value)));
}

export type AppRoute = Extract<Route, { name: 'app' }>;

export interface ChatInterfaceProps {
  userId: string;
  onLogout?: () => Promise<void> | void;
  userDisplayName: string;
  username?: string;
  userEmail?: string;
  avatarUrl?: string | null;
  hasCustomAvatar?: boolean;
  onAvatarChange?: (change: AvatarChange) => void;
  onUsernameChange?: (username: string) => void;
  onReady?: () => void;
  route?: AppRoute | null;
  onNavigate?: (path: string, options?: { replace?: boolean }) => void;
}

function ChatInterface({ userId, onLogout, userDisplayName, username, userEmail, avatarUrl, hasCustomAvatar, onAvatarChange, onUsernameChange, onReady, route, onNavigate }: ChatInterfaceProps) {
  const chat = useDocChat(userId, route?.view === 'home' && !route?.chatId);
  const [sidebarOpen, setSidebarOpen] = useState(() => {
    if (window.innerWidth <= 768) return false;
    try {
      const stored = window.localStorage.getItem('docchat-sidebar-open');
      if (stored !== null) return stored === 'true';
    } catch { /* storage unavailable: fall through to default */ }
    return true;
  });
  useEffect(() => {
    if (window.innerWidth <= 768) return;
    try {
      window.localStorage.setItem('docchat-sidebar-open', String(sidebarOpen));
    } catch { /* storage unavailable: state still works for the session */ }
  }, [sidebarOpen]);
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    try {
      const stored = window.localStorage.getItem('docchat-sidebar-width');
      if (stored !== null) return clampSidebarWidth(stored);
    } catch { /* storage unavailable: fall through to default */ }
    return SIDEBAR_DEFAULT_WIDTH;
  });
  const [sidebarDragging, setSidebarDragging] = useState(false);
  useEffect(() => {
    try {
      window.localStorage.setItem('docchat-sidebar-width', String(sidebarWidth));
    } catch { /* storage unavailable: state still works for the session */ }
  }, [sidebarWidth]);
  const onSidebarResizeStart = useCallback((event: PointerEvent<HTMLDivElement>) => {
    if (window.innerWidth <= 768) return;
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = sidebarWidth;
    setSidebarDragging(true);
    const move = (e: globalThis.PointerEvent) => {
      setSidebarWidth(clampSidebarWidth(startWidth + e.clientX - startX));
    };
    const up = () => {
      setSidebarDragging(false);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }, [sidebarWidth]);
  const onSidebarResizeKeyDown = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 24 : 8;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setSidebarWidth((width) => clampSidebarWidth(width - step));
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      setSidebarWidth((width) => clampSidebarWidth(width + step));
    } else if (event.key === 'Home') {
      event.preventDefault();
      setSidebarWidth(SIDEBAR_MIN_WIDTH);
    } else if (event.key === 'End') {
      event.preventDefault();
      setSidebarWidth(sidebarMaxWidth());
    }
  }, []);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [pendingPrompt, setPendingPrompt] = useState('');
  const [selectorOpenRequest, setSelectorOpenRequest] = useState(0);
  const pendingSubmitRef = useRef(false);
  // Store the preferred viewer width in pixels, independent of the
  // sidebar. CSS clamps it against the live remaining workspace only
  // when necessary, and restores the preference when space returns.
  const initialWorkspaceWidth = Math.max(320, window.innerWidth - (sidebarOpen ? sidebarWidth : 58));
  const [viewerWidth, setViewerWidth] = useState(() => {
    try {
      const stored = Number(window.localStorage.getItem('docchat-viewer-width-px'));
      if (Number.isFinite(stored) && stored >= 320) return stored;
      const legacy = Number(window.localStorage.getItem('docchat-viewer-width-pct'));
      if (Number.isFinite(legacy) && legacy > 0) {
        return Math.max(320, Math.round(initialWorkspaceWidth * Math.max(25, Math.min(60, legacy)) / 100));
      }
    } catch { /* storage unavailable */ }
    return Math.max(320, Math.round(initialWorkspaceWidth * .39));
  });
  const [viewerDragging, setViewerDragging] = useState(false);
  const [viewerClosing, setViewerClosing] = useState(false);
  const viewerCloseTimerRef = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(viewerCloseTimerRef.current), []);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const availableViewerWidth = useCallback(() => Math.max(320,
    (workspaceRef.current?.clientWidth || initialWorkspaceWidth) - 360
  ), [initialWorkspaceWidth]);
  const clampViewerWidth = useCallback((width: number) => Math.round(
    Math.max(320, Math.min(availableViewerWidth(), width))
  ), [availableViewerWidth]);
  useEffect(() => {
    try {
      window.localStorage.setItem('docchat-viewer-width-px', String(viewerWidth));
    } catch { /* storage unavailable */ }
  }, [viewerWidth]);
  const onDividerPointerDown = useCallback((event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const divider = event.currentTarget;
    let latest = viewerWidth;
    let moved = false;
    try { divider?.setPointerCapture?.(event.pointerId); } catch { /* capture unsupported */ }
    setViewerDragging(true);
    const move = (e: globalThis.PointerEvent) => {
      const rect = workspaceRef.current?.getBoundingClientRect();
      if (!rect?.width) return;
      moved = true;
      latest = Math.round(Math.max(320, Math.min(Math.max(320, rect.width - 360), rect.right - e.clientX)));
      workspaceRef.current?.style.setProperty('--viewer-width', `${latest}px`);
      divider?.setAttribute('aria-valuenow', String(latest));
    };
    const up = () => {
      setViewerDragging(false);
      if (moved) setViewerWidth(latest);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }, [viewerWidth]);
  const onDividerKeyDown = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 40 : 16;
    const current = clampViewerWidth(viewerWidth);
    let next: number | null = null;
    if (event.key === 'ArrowLeft') next = clampViewerWidth(current + step);
    else if (event.key === 'ArrowRight') next = clampViewerWidth(current - step);
    else if (event.key === 'Home') next = 320;
    else if (event.key === 'End') next = availableViewerWidth();
    if (next === null) return;
    event.preventDefault();
    setViewerWidth(next);
  }, [availableViewerWidth, clampViewerWidth, viewerWidth]);
  const [renamingHeader, setRenamingHeader] = useState(false);
  const [headerRenameValue, setHeaderRenameValue] = useState('');
  const topbarRef = useRef<HTMLDivElement>(null);
  const view = route?.view || 'home';
  const routeChatId = route?.chatId || null;
  const loadedRouteRef = useRef<string | null | undefined>(undefined);
  // Render-adjusted route history: remembers which chat the route
  // just left so returning to /app can show a placeholder instead
  // of the previous chat for the frame before the effect clears it.
  const [routeHistory, setRouteHistory] = useState<{ chatId: string | null; leftChatId: string | null }>({ chatId: routeChatId, leftChatId: null });
  if (routeChatId !== routeHistory.chatId) {
    setRouteHistory({
      chatId: routeChatId,
      leftChatId: routeChatId ? null : routeHistory.chatId,
    });
  }
  // Shared route motion: only the content region animates on a
  // view, chat or settings-tab change (including Back/Forward,
  // which reverse the order direction). The sidebar, header and
  // composer stay mounted and stationary, and nothing remounts,
  // so scroll, focus and loaded state survive the transition.
  // Settings tab is excluded: animating the whole settings scroll
  // region (title + tabs) on a tab switch ghosted the headings.
  // SettingsPage animates only its tab panel instead.
  const routeMotionKey = `${view}:${routeChatId || ''}`;
  const [routeMotion, setRouteMotion] = useState({ key: routeMotionKey, className: '' });
  if (routeMotionKey !== routeMotion.key) {
    const viewOrder: Record<string, number> = { home: 0, documents: 1, help: 2, settings: 3 };
    const tabOrder: Record<string, number> = { '': 0, general: 0, account: 1, privacy: 2 };
    const [prevView, , prevTab] = routeMotion.key.split(':');
    const back = view !== prevView
      ? (viewOrder[view] ?? 0) < (viewOrder[prevView] ?? 0)
      : (tabOrder[route?.params?.get('tab') || ''] ?? 0) < (tabOrder[prevTab || ''] ?? 0);
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    setRouteMotion({
      key: routeMotionKey,
      className: reduced ? '' : back ? 'route-enter-back' : 'route-enter-forward',
    });
  }
  useEffect(() => {
    if (!routeMotion.className) return undefined;
    const timer = window.setTimeout(
      () => setRouteMotion((current) => ({ ...current, className: '' })), 300);
    return () => window.clearTimeout(timer);
  }, [routeMotion.className, routeMotion.key]);
  const previousRouteChatIdRef = useRef<string | null | undefined>(undefined);
  // Derive the pending state during render, not after the route effect.
  // A direct existing-chat URL cannot ever be interpreted as a new chat.
  const conversationStatus = view !== 'home'
    ? 'ready'
    : conversationStatusFor({
        routeChatId,
        currentChatId: chat.currentChatId,
        conversationLoad: chat.conversationLoad,
        loadedRouteChatId: routeHistory.leftChatId,
      });
  const selectionPending = conversationStatus === 'loading' || chat.filesStatus === 'loading';
  const selectionUnavailable = conversationStatus === 'error' || chat.filesStatus === 'error';
  const selectionLayoutKey = `docchat-selection-layout:v1:${userId}:${routeChatId || 'new'}`;
  let pendingChipCount = 0;
  if (selectionPending) {
    try { pendingChipCount = Math.min(4, Math.max(0, Number(sessionStorage.getItem(selectionLayoutKey)) || 0)); } catch { /* storage optional */ }
  }
  useEffect(() => {
    if (view !== 'home' || selectionPending || selectionUnavailable) return;
    const valid = chat.selectedFiles.filter((id) => chat.files.some((file) => file.id === id));
    try {
      sessionStorage.setItem(selectionLayoutKey, String(valid.length));
      if (!routeChatId) sessionStorage.setItem(`docchat-draft-docs:v1:${userId}`, JSON.stringify(valid));
    } catch { /* storage optional */ }
  }, [view, selectionPending, selectionUnavailable, selectionLayoutKey, routeChatId, userId, chat.selectedFiles, chat.files]);
  const viewerDocId = route?.params?.get('document') || null;
  const viewerPage = route?.params?.get('page') || null;
  const viewerChunk = route?.params?.get('chunk') || null;
  const viewerCitationNo = route?.params?.get('citation') || null;
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Suggested prompts are document questions. With no eligible
  // document selected they must not create a chat or an AI request:
  // preserve the prompt, open the existing selector, and submit
  // only from its Continue action. Dismissing the selector cancels.
  const eligibleSelectedCount = chat.files.filter(
    (file) => chat.selectedFiles.includes(file.id)
      && !['failed', 'processing'].includes(file.ingestion_status)
  ).length;
  const handleSuggestedPrompt = useCallback((prompt: string) => {
    if (!prompt || chat.loading || pendingSubmitRef.current) return;
    if (eligibleSelectedCount > 0) {
      chat.sendMessage(prompt);
      return;
    }
    setPendingPrompt(prompt);
    setSelectorOpenRequest((n) => n + 1);
  }, [chat, eligibleSelectedCount]);
  const continuePendingPrompt = useCallback((prompt: string) => {
    if (!prompt || pendingSubmitRef.current) return;
    pendingSubmitRef.current = true;
    setPendingPrompt('');
    chat.sendMessage(prompt);
    // sendMessage guards on its own loading state; release the
    // duplicate-submit latch once this tick has handed off.
    window.setTimeout(() => { pendingSubmitRef.current = false; }, 0);
  }, [chat]);
  const cancelPendingPrompt = useCallback(() => setPendingPrompt(''), []);

  // Keyboard shortcuts (Cmd/Ctrl+K new chat, Cmd/Ctrl+/ focus the
  // composer) live at shell level so they work from every route.
  // Focus is requested through state and applied in an effect once
  // the composer has mounted, never via DOM queries or timeouts.
  const { newChat } = chat;
  const [focusRequest, setFocusRequest] = useState(0);
  const lastChatIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (view === 'home' && chat.currentChatId) {
      lastChatIdRef.current = chat.currentChatId;
    }
  }, [view, chat.currentChatId]);
  useEffect(() => {
    if (view === 'home' && focusRequest > 0) {
      textareaRef.current?.focus();
    }
  }, [view, focusRequest]);
  const goNewChat = useCallback(() => {
    setPendingPrompt('');
    newChat();
    onNavigate?.('/app');
    setFocusRequest((n) => n + 1);
  }, [newChat, onNavigate]);
  const focusComposer = useCallback(() => {
    if (view !== 'home') {
      const lastId = lastChatIdRef.current;
      // Prefer the chat active earlier this session. On a direct
      // load of Documents/Settings/Help there is none yet, so fall
      // back to the most recent accessible chat. fetchChats orders
      // by updated_at descending; sort a copy defensively anyway so
      // local reordering cannot change the target.
      const sessionChat =
        lastId && chat.chats.some((c) => c.id === lastId) ? lastId : null;
      const mostRecentChat = [...(chat.chats as SidebarChat[])].sort((a, b) => {
        const aTime = Date.parse(a.updated_at || a.created_at || '') || 0;
        const bTime = Date.parse(b.updated_at || b.created_at || '') || 0;
        return bTime - aTime;
      })[0]?.id;
      const targetId = sessionChat || mostRecentChat;
      onNavigate?.(targetId ? chatPath(targetId) : '/app');
    }
    setFocusRequest((n) => n + 1);
  }, [view, chat.chats, onNavigate]);
  useKeyboardShortcuts({ onNewChat: goNewChat, onFocusComposer: focusComposer });

  useEffect(() => {
    if (!chat.initialLoading) onReady?.();
  }, [chat.initialLoading, onReady]);

  // MessageList owns Message Scroller anchoring for the conversation.
  // URL is the source of truth: loading a chat, going back to a
  // previous chat, or opening /app directly all flow through here.
  const { loadChat, currentChatId } = chat;
  useEffect(() => {
    if (view !== 'home') return;
    const previousRouteChatId = previousRouteChatIdRef.current;
    previousRouteChatIdRef.current = routeChatId;
    if (routeChatId && routeChatId !== currentChatId && loadedRouteRef.current !== routeChatId) {
      loadedRouteRef.current = routeChatId;
      loadChat(routeChatId);
    } else if (!routeChatId && previousRouteChatId) {
      // Navigating back to /app from a chat starts fresh. A freshly
      // saved chat (route still /app, no previous chat route) must
      // not clear its messages or document selection here.
      loadedRouteRef.current = currentChatId;
      newChat();
    }
  }, [view, routeChatId, currentChatId, loadChat, newChat]);

  // A freshly saved chat gets its id in the URL (replace, same page).
  useEffect(() => {
    if (view === 'home' && currentChatId && !routeChatId && previousRouteChatIdRef.current === null && loadedRouteRef.current !== currentChatId) {
      loadedRouteRef.current = currentChatId;
      onNavigate?.(chatPath(currentChatId), { replace: true });
    }
  }, [view, currentChatId, routeChatId, onNavigate]);

  const goView = (next: AppView) => {
    setHeaderMenuOpen(false);
    onNavigate?.(appViewPath(next, chat.currentChatId));
  };
  const settingsTab = route?.params?.get('tab') || 'general';
  useEffect(() => {
    if (view === 'settings' && !['general', 'account', 'privacy'].includes(settingsTab)) {
      onNavigate?.('/app/settings', { replace: true });
    }
  }, [view, settingsTab, onNavigate]);
  const [openedCitation, setOpenedCitation] = useState<{
    documentId: string;
    chatId: string | null;
    citation: ViewerCitation;
  } | null>(null);
  // Historical citations stay usable after refresh, conversation
  // switches and selection changes: restore the excerpt from the
  // saved message citations (URL carries document/chunk/citation),
  // independent of the current composer selection.
  const restoredCitation = viewerDocId && conversationStatus === 'ready'
    ? chat.messages.flatMap((msg): MessageCitation[] => msg.citations || []).find((c) => {
        const docId = c.documentId ?? c.fileId ?? c.file_id;
        if (docId !== viewerDocId) return false;
        if (viewerChunk !== null) return String(c.chunkIndex ?? c.chunk_index ?? '') === viewerChunk;
        if (viewerCitationNo !== null) return String(c.citation ?? '') === viewerCitationNo;
        return true;
      }) || null
    : null;
  const viewerCitation =
    openedCitation?.documentId === viewerDocId &&
    openedCitation?.chatId === (routeChatId || chat.currentChatId || null)
      ? openedCitation.citation
      : restoredCitation ||
        (viewerDocId && viewerPage
          ? { documentId: viewerDocId, pageNumber: Number(viewerPage) }
          : null);
  const viewerPending = Boolean(viewerDocId && selectionPending);
  const viewerFile = !viewerPending && (
    (viewerDocId ? chat.files.find((f) => f.id === viewerDocId) : null) ||
    (viewerCitation
      ? {
          id: viewerDocId || '',
          file_name: viewerCitation.fileName || viewerCitation.file_name || 'Document',
          file_type: '',
          // NaN keeps formatBytes returning null, as a missing
          // stored size did before this fallback was typed.
          file_size: Number.NaN,
          token_estimate: null,
          indexed_at: null,
          index_truncated: false,
          chunk_count: 0,
          storage_path: null,
          page_count: null,
          ingestion_status: 'ready' as const,
          ingestion_error: null,
          extraction_method: null,
          created_at: null,
        }
      : null));
  const viewer = viewerFile ? { file: viewerFile, citation: viewerCitation } : null;
  const viewerOpen = Boolean(viewer || viewerPending);
  // Report the actual clamped size to assistive technology without
  // updating React on each animated sidebar frame.
  useEffect(() => {
    const workspace = workspaceRef.current;
    if (!viewerOpen || !workspace || typeof ResizeObserver === 'undefined') return undefined;
    const sync = () => {
      const divider = workspace.querySelector('.viewer-divider');
      const panel = workspace.querySelector('.document-viewer');
      if (!divider || !panel) return;
      divider.setAttribute('aria-valuemax', String(Math.max(320, workspace.clientWidth - 360)));
      divider.setAttribute('aria-valuenow', String(Math.round(panel.getBoundingClientRect().width)));
    };
    const observer = new ResizeObserver(sync);
    observer.observe(workspace);
    const panel = workspace.querySelector('.document-viewer');
    if (panel) observer.observe(panel);
    return () => observer.disconnect();
  }, [viewerOpen]);
  const openViewer = useCallback((file: DocumentFile, citation?: ViewerCitation | null) => {
    window.clearTimeout(viewerCloseTimerRef.current);
    setViewerClosing(false);
    setOpenedCitation(
      citation
        ? {
            documentId: file.id,
            chatId: routeChatId || chat.currentChatId || null,
            citation: { ...citation, documentId: file.id },
          }
        : null
    );
    const page = citation?.pageNumber ?? citation?.page_number;
    const chunk = citation?.chunkIndex ?? citation?.chunk_index;
    const base = view === 'home' ? chatPath(chat.currentChatId) : appViewPath(view, chat.currentChatId);
    const params = new URLSearchParams({ document: file.id });
    if (page) params.set('page', String(page));
    if (chunk !== undefined && chunk !== null) params.set('chunk', String(chunk));
    if (citation?.citation) params.set('citation', String(citation.citation));
    onNavigate?.(`${base}?${params.toString()}`);
  }, [view, chat.currentChatId, routeChatId, onNavigate]);
  const closeViewer = () => {
    const base = view === 'home' ? chatPath(chat.currentChatId) : appViewPath(view, chat.currentChatId);
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced || viewerClosing) { onNavigate?.(base); return; }
    // Keep the preview mounted for one exit beat, then navigate.
    // Interruptible: reopening clears the pending close below.
    setViewerClosing(true);
    viewerCloseTimerRef.current = window.setTimeout(() => {
      setViewerClosing(false);
      onNavigate?.(base);
    }, 170);
  };

  const currentChat = chat.chats.find((c) => c.id === (routeChatId || chat.currentChatId)) ||
    (routeChatId && routeChatId === chat.currentChatId && chat.loadedTitle ? { id: routeChatId, title: chat.loadedTitle } : null);
  const chatTitle = currentChat?.title || (routeChatId || chat.messages.length ? 'Current chat' : 'New chat');
  const { files: chatFiles } = chat;
  const openCitation = useCallback((citation: MessageCitation) => {
    const file = chatFiles.find(
      (f) => f.id === (citation.documentId ?? citation.fileId ?? citation.file_id)
    ) || chatFiles.find((f) => f.file_name === (citation.fileName || citation.file_name));
    if (file) openViewer(file, citation);
  }, [chatFiles, openViewer]);
  useEffect(() => {
    if (!headerMenuOpen) return undefined;
    const onPointer = (e: globalThis.PointerEvent) => {
      const target = e.target instanceof Node ? e.target : null;
      if (!topbarRef.current?.contains(target)) setHeaderMenuOpen(false);
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setHeaderMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [headerMenuOpen]);

  const submitHeaderRename = async () => {
    const title = headerRenameValue.trim();
    setRenamingHeader(false);
    if (currentChat && title && title !== currentChat.title) {
      await chat.renameChat(currentChat.id, title);
    }
  };

  const conversationMenu = headerMenuOpen && currentChat && view === 'home' ? (
    <div className="header-conversation-menu" role="menu" aria-label="Conversation actions">
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          setHeaderMenuOpen(false);
          setHeaderRenameValue(currentChat.title);
          setRenamingHeader(true);
        }}
      >
        Rename
      </button>
      <button
        type="button"
        role="menuitem"
        className="destructive"
        onClick={async () => {
          setHeaderMenuOpen(false);
          if (confirm('Delete this chat?')) {
            await chat.deleteChat(currentChat.id);
            if (routeChatId === currentChat.id) onNavigate?.('/app', { replace: true });
          }
        }}
      >
        Delete
      </button>
    </div>
  ) : null;

  return (
    <div className={`fullscreen-chat docsgpt-layout anything-layout proposed-layout${sidebarDragging ? ' sidebar-resizing' : ''}`}>
      <Sidebar
        open={sidebarOpen}
        width={sidebarWidth}
        maxWidth={sidebarMaxWidth()}
        dragging={sidebarDragging}
        onResizeStart={onSidebarResizeStart}
        onResizeKeyDown={onSidebarResizeKeyDown}
        chats={chat.chats}
        currentChatId={routeChatId || (conversationStatus === 'ready' ? chat.currentChatId : null)}
        historyStatus={chat.historyStatus}
        onRetryHistory={chat.refreshChats}
        selectionPending={selectionPending || selectionUnavailable}
        selectedTokens={chat.selectedTokens}
        selectedCount={chat.selectedFiles.length}
        userDisplayName={userDisplayName}
        avatarUrl={avatarUrl}
        view={view}
        onNavigate={(next) => { goView(next); if (window.innerWidth <= 768) setSidebarOpen(false); }}
        onNewChat={() => { goNewChat(); if (window.innerWidth <= 768) setSidebarOpen(false); }}
        onLoadChat={(id) => { onNavigate?.(chatPath(id)); if (window.innerWidth <= 768) setSidebarOpen(false); }}
        onRenameChat={chat.renameChat}
        onDeleteChat={async (id) => { await chat.deleteChat(id); if (routeChatId === id) onNavigate?.('/app', { replace: true }); }}
        onCollapse={() => setSidebarOpen(false)}
        onOpenSettingsTab={(tab) => {
          onNavigate?.(tab === 'general' ? '/app/settings' : `/app/settings?tab=${tab}`);
          if (window.innerWidth <= 768) setSidebarOpen(false);
        }}
        onSignOut={onLogout}
      />

      <div
        ref={workspaceRef}
        className={`chat-workspace ${viewerOpen ? 'viewer-open' : ''}${viewerClosing ? ' viewer-closing' : ''}${viewerDragging ? ' viewer-dragging' : ''}`}
        style={viewerOpen ? { '--viewer-width': `${viewerWidth}px` } : undefined}
      >
      <div className="chat-main-area">
        <div className="chat-topbar" ref={topbarRef}>
          <button
            type="button"
            className="sidebar-toggle sidebar-topbar-toggle"
            aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
            aria-expanded={sidebarOpen}
            title={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
            onClick={() => setSidebarOpen((open) => !open)}
          >
            {sidebarOpen ? (
              <svg data-icon="panel-left-close" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><rect width="18" height="18" x="3" y="3" rx="2" /><path d="M9 3v18" /><path d="m16 15-3-3 3-3" /></svg>
            ) : (
              <svg data-icon="panel-left-open" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><rect width="18" height="18" x="3" y="3" rx="2" /><path d="M9 3v18" /><path d="m14 9 3 3-3 3" /></svg>
            )}
          </button>
          {view === 'home' && routeChatId && conversationStatus === 'error' ? (
            <div className="chat-topbar-title">Conversation unavailable</div>
          ) : (view === 'home' && conversationStatus === 'loading') || (view === 'home' && routeChatId && !currentChat && chat.historyStatus === 'loading') ? (
            <span className="reload-placeholder reload-title" role="status" aria-label="Loading conversation title" />
          ) : renamingHeader && currentChat ? (
            <form
              className="header-rename-form"
              onSubmit={(e) => { e.preventDefault(); submitHeaderRename(); }}
            >
              <input
                aria-label={`Rename ${currentChat.title}`}
                value={headerRenameValue}
                autoFocus
                onChange={(e) => setHeaderRenameValue(e.target.value)}
                onBlur={submitHeaderRename}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setRenamingHeader(false);
                }}
              />
            </form>
          ) : currentChat && view === 'home' ? (
            <button
              type="button"
              className="chat-topbar-title chat-title-menu-btn"
              title={chatTitle}
              aria-haspopup="menu"
              aria-expanded={headerMenuOpen}
              onClick={() => setHeaderMenuOpen((value) => !value)}
            >
              <span>{chatTitle}</span>
              <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
            </button>
          ) : (
            <div className="chat-topbar-title" title={chatTitle}>
              {view === 'home' ? chatTitle : view === 'documents' ? 'My Documents' : view[0].toUpperCase() + view.slice(1)}
            </div>
          )}
          <span className="chat-topbar-spacer" />
          {chat.toast && (
            <div className="toast" role="status" aria-live="polite">
              {chat.toast}
            </div>
          )}
          {currentChat && view === 'home' && conversationStatus === 'ready' && (
            <button
              type="button"
              className="header-menu-btn"
              aria-label="Conversation actions"
              aria-haspopup="menu"
              aria-expanded={headerMenuOpen}
              onClick={() => setHeaderMenuOpen((value) => !value)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></svg>
            </button>
          )}
          {conversationMenu}
        </div>
        {view === 'documents' ? (
          <div className={`documents-workspace ${routeMotion.className}`}>
            <DocumentsPage
              files={chat.files}
              selectedFiles={chat.selectedFiles}
              indexedIds={chat.indexedIds}
              indexingId={chat.indexingId}
              uploadProgress={chat.uploadProgress}
              loading={chat.filesStatus === 'loading'}
              error={chat.filesError}
              wouldExceedLimit={chat.wouldExceedLimit}
              onToggleFile={chat.toggleFileSelection}
              onSelectFiles={chat.selectFiles}
              onIndexFile={chat.indexFile}
              onDeleteFile={chat.deleteFile}
              onUploadFile={chat.uploadFile}
              onRetryFile={chat.retryFile}
              onRetryLoad={chat.refreshFiles}
              onPreviewFile={(file) => openViewer(file)}
              onDownloadFile={chat.downloadFile}
              onSelectForChat={(id) => chat.selectFiles([...new Set([...chat.selectedFiles, id])])}
              onChatWithSelected={(ids) => {
                const chosen = chat.selectFiles(ids);
                if (!chosen.length) return;
                chat.newChat();
                chat.setSelectedFiles(chosen);
                onNavigate?.('/app');
              }}
            />
          </div>
        ) : view === 'help' ? (
          <div className={`help-scroll ${routeMotion.className}`}>
            <HelpCentre />
          </div>
        ) : view === 'settings' ? (
          <div className={`settings-scroll ${routeMotion.className}`}>
            <SettingsPage
              userDisplayName={userDisplayName}
              username={username}
              userEmail={userEmail}
              avatarUrl={avatarUrl}
              hasCustomAvatar={hasCustomAvatar}
              onAvatarChange={onAvatarChange}
              onSignOut={onLogout}
              onUsernameChange={onUsernameChange}
              onAccountDeleted={onLogout}
              settingsTab={settingsTab}
              onTabChange={(tab) => onNavigate?.(
                tab === 'general' ? '/app/settings' : `/app/settings?tab=${tab}`
              )}
            />
          </div>
        ) : (
          <>
        <div className={`chat-messages-area ${routeMotion.className}`}>
          <MessageList
            messages={conversationStatus === 'ready' ? chat.messages : []}
            conversationStatus={conversationStatus}
            existingConversation={Boolean(routeChatId)}
            onRetryConversation={() => { if (routeChatId) loadChat(routeChatId); }}
            loading={chat.loading}
            copiedId={chat.copiedId}
            onSendPrompt={handleSuggestedPrompt}
            promptsDisabled={selectionPending || selectionUnavailable}
            onCopy={chat.copyAnswer}
            onRegenerate={chat.regenerateLastAnswer}
            onOpenCitation={openCitation}
          />
        </div>

        <Composer
          ref={textareaRef}
          input={chat.input}
          loading={chat.loading}
          failedQuestion={chat.failedQuestion}
          onInput={chat.setInput}
          onSend={() => chat.sendMessage()}
          onStop={chat.stopGenerating}
          onRetry={(question) => chat.sendMessage(question, { retry: true })}
          files={chat.files}
          selectedFiles={chat.selectedFiles}
          wouldExceedLimit={chat.wouldExceedLimit}
          uploadProgress={chat.uploadProgress}
          onToggleFile={chat.toggleFileSelection}
          onUploadFile={chat.uploadFile}
          indexedIds={chat.indexedIds}
          indexingId={chat.indexingId}
          selectionPending={selectionPending}
          pendingChipCount={pendingChipCount}
          selectionUnavailable={selectionUnavailable}
          onRetrySelection={chat.filesStatus === 'error' && conversationStatus !== 'error' ? chat.refreshFiles : undefined}
          filesLoading={chat.filesStatus === 'loading'}
          filesError={chat.filesError}
          onRetryLoad={chat.refreshFiles}
          onSelectFiles={chat.selectFiles}
          pendingPrompt={pendingPrompt}
          selectorOpenRequest={selectorOpenRequest}
          onContinuePendingPrompt={continuePendingPrompt}
          onCancelPendingPrompt={cancelPendingPrompt}
        />
          </>
        )}
      </div>
      {viewerOpen && (
        <>
          <div
            className="viewer-divider"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize source viewer"
            aria-valuemin={320}
            aria-valuemax={Math.max(320, initialWorkspaceWidth - 360)}
            aria-valuenow={Math.min(viewerWidth, Math.max(320, initialWorkspaceWidth - 360))}
            tabIndex={0}
            onPointerDown={onDividerPointerDown}
            onKeyDown={onDividerKeyDown}
          />
          {viewerPending ? <aside className="document-viewer reload-viewer" role="status" aria-label="Loading document preview"><span className="reload-placeholder reload-title" /><span className="reload-placeholder reload-line" /><span className="reload-placeholder reload-line short" /></aside> : <DocumentViewer
            key={`${userId}:${routeChatId || view}:${viewerDocId}`}
            preferenceKey={`docchat-pdf-view:v1:${userId}:${routeChatId || view}:${viewerDocId}`}
            file={viewer?.file ?? null}
            citation={viewer?.citation}
            onClose={closeViewer}
            panelResizing={viewerDragging}
          />}
        </>
      )}
      </div>
    </div>
  );
}

export default ChatInterface;
