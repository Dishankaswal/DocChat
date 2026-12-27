// Minimalist sidebar following the official shadcn/ui sidebar
// pattern (header, menu, grouped menu sections, footer, icon-only
// collapsed state), implemented with plain React because DocChat has
// no Tailwind/shadcn stack. Icons are Lucide-style inline SVGs so no
// dependency is added. All colours come from semantic theme tokens.
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ButtonHTMLAttributes, type KeyboardEvent, type PointerEvent, type ReactElement, type Ref } from 'react';
import type { ChatSummary, ThemePreference } from '../../types/domain';
import type { AppView } from '../../types/routes';
import type { LoadStatus } from '../../hooks/useDocChat';
import { errorMessage } from '../../utils/errorMessage';
import { createPortal } from 'react-dom';
import { GEMINI_TOKEN_LIMIT } from '../../hooks/useDocChat';
import { THEME_CHANGE_EVENT, resolvedTheme, setThemePreference } from '../../utils/theme';
import { documentContextSummary, formatTokenCount } from '../../utils/documentContext';
import { isMacPlatform, shortcutModifierLabel } from '../../hooks/useKeyboardShortcuts';

const iconProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const;

const ICONS = {
  panel: <svg {...iconProps} data-icon="panel-left"><rect width="18" height="18" x="3" y="3" rx="2" /><path d="M9 3v18" /></svg>,
  logo: <svg {...iconProps}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 17h4" /></svg>,
  newChat: <svg {...iconProps} data-icon="square-pen"><path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.375 2.625a2.121 2.121 0 1 1 3 3L12 15l-4 1 1-4Z" /></svg>,
  search: <svg {...iconProps} data-icon="search"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>,
  documents: <svg {...iconProps} data-icon="folder-open"><path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v2" /></svg>,
  settings: <svg {...iconProps} data-icon="settings"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.9 2.9l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.2a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.9-2.9l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.2a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.9-2.9l.1.1a1.7 1.7 0 0 0 1.9.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.2a1.7 1.7 0 0 0 1 1.5h0a1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.9 2.9l-.1.1a1.7 1.7 0 0 0-.3 1.9v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.2a1.7 1.7 0 0 0-1.4 1z" /></svg>,
  help: <svg {...iconProps} data-icon="circle-help"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>,
  ellipsis: <svg {...iconProps}><circle cx="5" cy="12" r="1" fill="currentColor" /><circle cx="12" cy="12" r="1" fill="currentColor" /><circle cx="19" cy="12" r="1" fill="currentColor" /></svg>,
  rename: <svg {...iconProps}><path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" /></svg>,
  trash: <svg {...iconProps}><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m3 0-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /></svg>,
  sun: <svg {...iconProps} data-icon="sun"><circle cx="12" cy="12" r="4" /><path d="M12 2v2" /><path d="M12 20v2" /><path d="m4.93 4.93 1.41 1.41" /><path d="m17.66 17.66 1.41 1.41" /><path d="M2 12h2" /><path d="M20 12h2" /><path d="m6.34 17.66-1.41 1.41" /><path d="m19.07 4.93-1.41 1.41" /></svg>,
  moon: <svg {...iconProps} data-icon="moon"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /></svg>,
  chevrons: <svg {...iconProps} data-icon="chevrons-up-down"><path d="m7 15 5 5 5-5" /><path d="m7 9 5-5 5 5" /></svg>,
  userRound: <svg {...iconProps} data-icon="user-round"><circle cx="12" cy="8" r="5" /><path d="M20 21a8 8 0 0 0-16 0" /></svg>,
  shield: <svg {...iconProps} data-icon="shield"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /></svg>,
  logOut: <svg {...iconProps} data-icon="log-out"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></svg>,
  info: <svg {...iconProps} data-icon="info"><circle cx="12" cy="12" r="10" /><path d="M12 16v-4" /><path d="M12 8h.01" /></svg>,
  message: <svg {...iconProps} data-icon="message-square"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>,
  chevronRight: <svg {...iconProps} data-icon="chevron-right"><path d="m9 18 6-6-6-6" /></svg>,
  x: <svg {...iconProps} data-icon="x"><path d="M18 6 6 18M6 6l12 12" /></svg>,
  loader: <svg {...iconProps} data-icon="loader-circle" className="account-spinner"><path d="M21 12a9 9 0 1 1-6.219-8.56" /></svg>,
};

export const CHAT_GROUPS = ['Today', 'Yesterday', 'Previous 7 Days', 'Previous 30 Days', 'Older'] as const;
export type ChatGroupLabel = (typeof CHAT_GROUPS)[number];
export type SidebarChat = ChatSummary & { created_at?: string | null };

// Sidebar typography grows smoothly with the expanded width:
// current sizes at the 236px default, up to 10% larger at the
// 360px maximum, clamped outside that range so narrower widths
// (218px minimum) keep the approved typography.
export function sidebarTypeScale(width: number): number {
  const value = Number(width);
  if (!Number.isFinite(value)) return 1;
  const progress = Math.max(0, Math.min(1, (value - 236) / (360 - 236)));
  return Number((1 + 0.1 * progress).toFixed(4));
}

export function chatGroupLabel(updatedAt: string | null | undefined, now = new Date()): ChatGroupLabel {
  const date = new Date(updatedAt || '');
  if (Number.isNaN(date.getTime())) return 'Older';
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const days = Math.round((startOfDay(now).getTime() - startOfDay(date).getTime()) / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days <= 7) return 'Previous 7 Days';
  if (days <= 30) return 'Previous 30 Days';
  return 'Older';
}

export function groupChats(
  chats: SidebarChat[],
  now = new Date()
): { label: ChatGroupLabel; chats: SidebarChat[] }[] {
  const groups = new Map<ChatGroupLabel, SidebarChat[]>(
    CHAT_GROUPS.map((label) => [label, []])
  );
  for (const chat of chats) groups.get(chatGroupLabel(chat.updated_at, now))?.push(chat);
  return CHAT_GROUPS
    .map((label) => ({ label, chats: groups.get(label) || [] }))
    .filter((group) => group.chats.length > 0);
}

export interface SidebarProps {
  open: boolean;
  width?: number;
  maxWidth?: number;
  dragging?: boolean;
  onResizeStart?: (event: PointerEvent<HTMLDivElement>) => void;
  onResizeKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
  chats: SidebarChat[];
  historyStatus?: LoadStatus;
  onRetryHistory?: () => void;
  selectionPending?: boolean;
  currentChatId?: string | null;
  selectedTokens: number;
  selectedCount?: number | null;
  documentTokenLimit?: number;
  userDisplayName: string;
  avatarUrl?: string | null;
  view: AppView;
  onNavigate: (view: AppView) => void;
  onNewChat: () => void;
  onLoadChat: (chatId: string) => void;
  onRenameChat?: (chatId: string, title: string) => Promise<void> | void;
  onDeleteChat: (chatId: string) => void;
  onCollapse?: () => void;
  onOpenSettingsTab?: (tab: string) => void;
  onSignOut?: () => Promise<void> | void;
}

function Sidebar({
  open,
  width = 236,
  maxWidth = 360,
  dragging = false,
  onResizeStart,
  onResizeKeyDown,
  chats,
  historyStatus = 'ready',
  onRetryHistory,
  selectionPending = false,
  currentChatId,
  selectedTokens,
  selectedCount = null,
  documentTokenLimit = GEMINI_TOKEN_LIMIT,
  userDisplayName,
  avatarUrl,
  view,
  onNavigate,
  onNewChat,
  onLoadChat,
  onRenameChat,
  onDeleteChat,
  onCollapse,
  onOpenSettingsTab,
  onSignOut,
}: SidebarProps) {
  // Search lives in a centred dialog portalled above the shell, not
  // inline in the sidebar, so opening it never shifts history or
  // expands a collapsed rail. It closes on route changes.
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchClosing, setSearchClosing] = useState(false);
  const [searchBodyHeight, setSearchBodyHeight] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [activeSearchIndex, setActiveSearchIndex] = useState(0);
  const [menuChatId, setMenuChatId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [accountOpen, setAccountOpen] = useState(false);
  const [accountPos, setAccountPos] = useState<{ left: number; width: number; bottom: number; maxHeight: number } | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState('');
  const [resolved, setResolved] = useState(() => resolvedTheme());
  const [activeNav, setActiveNav] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const searchTriggerRef = useRef<HTMLButtonElement>(null);
  const searchDialogRef = useRef<HTMLDivElement>(null);
  const searchBodyInnerRef = useRef<HTMLDivElement>(null);
  const searchCloseTimerRef = useRef<number | undefined>(undefined);
  const searchListId = useId().replace(/:/g, '');
  const rootRef = useRef<HTMLElement>(null);
  const accountTriggerRef = useRef<HTMLButtonElement>(null);
  const accountNameRef = useRef<HTMLSpanElement>(null);
  const [accountNameTruncated, setAccountNameTruncated] = useState(false);
  const measureAccountName = useCallback(() => {
    const name = accountNameRef.current;
    setAccountNameTruncated(Boolean(name && name.clientWidth > 0 && name.scrollWidth > name.clientWidth + 1));
  }, []);
  useEffect(() => {
    measureAccountName();
    const observer = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(measureAccountName) : null;
    if (accountNameRef.current) observer?.observe(accountNameRef.current);
    return () => observer?.disconnect();
  }, [measureAccountName, userDisplayName, open, width]);
  const accountPopoverRef = useRef<HTMLDivElement>(null);

  const groups = useMemo(() => groupChats(chats), [chats]);
  const sortedChats = useMemo(
    () => [...chats].sort(
      (a, b) =>
        (Date.parse(b.updated_at || b.created_at || '') || 0) -
        (Date.parse(a.updated_at || a.created_at || '') || 0)
    ),
    [chats]
  );
  const searchQuery = query.trim().toLowerCase();
  const searchResults = searchQuery
    ? sortedChats.filter((c) => c.title.toLowerCase().includes(searchQuery))
    : sortedChats.slice(0, 10);
  const activeSearch = Math.min(
    activeSearchIndex,
    Math.max(0, searchResults.length - 1)
  );
  const searchOptionId = (index: number) => `${searchListId}-option-${index}`;
  const initials = (userDisplayName || 'DocChat')
    .split(/\s+/).filter(Boolean).slice(0, 2)
    .map((part) => part[0]).join('').toUpperCase();
  const context = documentContextSummary(selectedTokens, documentTokenLimit, selectedCount);
  const tokenSummary = context.limit
    ? `${formatTokenCount(context.tokens)} / ${formatTokenCount(context.limit)} tokens`
    : `${formatTokenCount(context.tokens)} tokens`;

  // Close menus on outside click or Escape, like shadcn dropdowns.
  useEffect(() => {
    if (!menuChatId && !accountOpen) return undefined;
    const onPointer = (e: globalThis.PointerEvent) => {
      const target = e.target instanceof Node ? e.target : null;
      if (!rootRef.current?.contains(target) && !accountPopoverRef.current?.contains(target)) {
        setMenuChatId(null);
        setAccountOpen(false);
      }
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuChatId(null);
        if (accountOpen) {
          setAccountOpen(false);
          accountTriggerRef.current?.focus();
        }
      }
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuChatId, accountOpen]);

  useEffect(() => {
    const sync = () => setResolved(resolvedTheme());
    window.addEventListener(THEME_CHANGE_EVENT, sync);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, sync);
  }, []);

  const chooseTheme = (value: ThemePreference) => {
    setThemePreference(value);
    setResolved(resolvedTheme());
  };

  const positionAccountPopover = useCallback(() => {
    const rect = accountTriggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.min(276, window.innerWidth - 16);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    const availableAbove = rect.top - 15;
    setAccountPos({
      left,
      width,
      bottom: Math.max(8, window.innerHeight - rect.top + 7),
      maxHeight: availableAbove >= 280 ? availableAbove : window.innerHeight - 16,
    });
  }, []);

  useEffect(() => {
    if (!accountOpen) return undefined;
    positionAccountPopover();
    window.addEventListener('resize', positionAccountPopover);
    window.addEventListener('scroll', positionAccountPopover, true);
    return () => {
      window.removeEventListener('resize', positionAccountPopover);
      window.removeEventListener('scroll', positionAccountPopover, true);
    };
  }, [accountOpen, positionAccountPopover]);

  // Route changes dismiss the non-modal account popover.
  const [previousView, setPreviousView] = useState(view);
  if (view !== previousView) {
    setPreviousView(view);
    if (accountOpen) setAccountOpen(false);
    if (searchOpen) {
      setSearchOpen(false);
      setSearchClosing(false);
      setSearchBodyHeight(null);
      setQuery('');
      setActiveSearchIndex(0);
    }
    if (activeNav === 'search') setActiveNav(null);
  }

  const openSettingsTab = (tab: string) => {
    setAccountOpen(false);
    if (onOpenSettingsTab) onOpenSettingsTab(tab);
    else navigate('settings', 'settings');
  };

  const signOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    setSignOutError('');
    try {
      await onSignOut?.();
      setAccountOpen(false);
    } catch (err) {
      setSignOutError(errorMessage(err) || 'Sign out failed. Please try again.');
    } finally {
      setSigningOut(false);
    }
  };

  useEffect(() => {
    if (searchOpen) searchRef.current?.focus();
  }, [searchOpen]);

  // Animate only the results region. The dialog is top-anchored and
  // its header is outside this measured region, so typing or clearing
  // never moves the input. Content taller than the cap scrolls inside.
  useEffect(() => {
    if (!searchOpen || !searchBodyInnerRef.current) return undefined;
    const inner = searchBodyInnerRef.current;
    const measure = () => {
      const cap = Math.max(0, Math.min(560, window.innerHeight - 32) - 57);
      setSearchBodyHeight(Math.min(inner.scrollHeight, cap));
    };
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(inner);
    window.addEventListener('resize', measure);
    return () => { observer?.disconnect(); window.removeEventListener('resize', measure); };
  }, [searchOpen, query, historyStatus, searchResults.length]);

  useEffect(() => {
    if (!searchOpen || !searchResults.length) return;
    document
      .getElementById(searchOptionId(activeSearch))
      ?.scrollIntoView?.({ block: 'nearest' });
    // searchOptionId is derived from a stable useId.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchOpen, activeSearch, searchResults.length]);

  const closeSearch = useCallback((returnFocus = true, immediate = false) => {
    const finish = () => {
      setSearchOpen(false);
      setSearchClosing(false);
      setSearchBodyHeight(null);
      setQuery('');
      setActiveSearchIndex(0);
    };
    setActiveNav((current) => (current === 'search' ? null : current));
    if (returnFocus) searchTriggerRef.current?.focus();
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (immediate || reduced) { finish(); return; }
    setSearchClosing(true);
    window.clearTimeout(searchCloseTimerRef.current);
    searchCloseTimerRef.current = window.setTimeout(finish, 180);
  }, []);

  const handleSearchNav = () => {
    setActiveNav('search');
    setQuery('');
    setActiveSearchIndex(0);
    setSearchClosing(false);
    setSearchBodyHeight(null);
    setSearchOpen(true);
  };

  const selectSearchChat = (chat: SidebarChat | undefined) => {
    if (!chat) return;
    closeSearch(true, true);
    setActiveNav(null);
    onLoadChat(chat.id);
  };

  const onSearchDialogKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeSearch();
      return;
    }
    if (event.key === 'Tab') {
      const focusable = searchDialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled])'
      );
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
      return;
    }
    // Arrow/Enter navigation belongs to the search input; the close
    // button keeps its native Enter/Space behaviour.
    if (event.target !== searchRef.current || !searchResults.length) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveSearchIndex((activeSearch + 1) % searchResults.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveSearchIndex(
        (activeSearch + searchResults.length - 1) % searchResults.length
      );
    } else if (event.key === 'Enter') {
      event.preventDefault();
      selectSearchChat(searchResults[activeSearch]);
    }
  };

  const navigate = (next: AppView, navKey: string) => {
    setActiveNav(navKey);
    setAccountOpen(false);
    onNavigate(next);
  };

  const submitRename = async (chat: SidebarChat) => {
    const title = renameValue.trim();
    setRenamingId(null);
    if (title && title !== chat.title) await onRenameChat?.(chat.id, title);
  };

  const navButton = (
    key: string,
    label: string,
    icon: ReactElement,
    onClick: () => void,
    isActive: boolean,
    extra: ButtonHTMLAttributes<HTMLButtonElement> & { ref?: Ref<HTMLButtonElement> } = {}
  ) => {
    const { ref, ...rest } = extra;
    return (
    <button
      ref={ref}
      type="button"
      className={`sidebar-nav-item${isActive ? ' active' : ''}`}
      aria-label={label}
      aria-current={isActive ? 'page' : undefined}
      data-tooltip={open ? undefined : label}
      onClick={onClick}
      {...rest}
    >
      <span className="sidebar-nav-icon" aria-hidden="true">{icon}</span>
      <span className="sidebar-label">{label}</span>
    </button>
    );
  };

  return (
    <>
      {open && (
        <button
          type="button"
          className="sidebar-backdrop"
          aria-label="Close sidebar"
          onClick={onCollapse}
        />
      )}
      <aside
        ref={rootRef}
        data-slot="sidebar"
        data-state={open ? 'expanded' : 'collapsed'}
        className={`chat-sidebar minimalist-sidebar ${open ? 'open' : 'closed collapsed'}${dragging ? ' sidebar-dragging' : ''}`}
        aria-label="Sidebar"
        style={{
          '--sidebar-expanded-width': `${width}px`,
          // Collapsed rail keeps the approved typography and icons.
          '--sidebar-type-scale': open ? sidebarTypeScale(width) : 1,
        }}
      >
        {open && (
          <div
            className="sidebar-resize-handle"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize sidebar"
            aria-valuemin={218}
            aria-valuemax={maxWidth}
            aria-valuenow={width}
            tabIndex={0}
            onPointerDown={onResizeStart}
            onKeyDown={onResizeKeyDown}
          />
        )}
        <div className="sidebar-header" data-slot="sidebar-header">
          <div className="sidebar-brand-row">
            <div className="sidebar-brand">
              <span className="sidebar-brand-icon" aria-hidden="true">{ICONS.logo}</span>
              <span className="sidebar-label sidebar-brand-text">
                <span className="sidebar-brand-name">DocChat</span>
                <span className="sidebar-workspace-subtitle">Personal workspace</span>
              </span>
            </div>
          </div>

          <button
            type="button"
            className="sidebar-new-chat-btn"
            aria-label="New chat"
            aria-keyshortcuts="Meta+K Control+K"
            title={`New chat (${shortcutModifierLabel(isMacPlatform())}+K)`}
            data-tooltip={open ? undefined : `New chat (${shortcutModifierLabel(isMacPlatform())}+K)`}
            onClick={() => { setActiveNav(null); onNewChat(); }}
          >
            <span className="sidebar-nav-icon" aria-hidden="true">{ICONS.newChat}</span>
            <span className="sidebar-label">New chat</span>
          </button>

          <nav className="sidebar-nav" aria-label="Primary">
            {navButton('search', 'Search chats', ICONS.search, () => handleSearchNav(), activeNav === 'search', {
              ref: searchTriggerRef,
              'aria-haspopup': 'dialog',
              'aria-expanded': searchOpen,
            })}
            {navButton('documents', 'My documents', ICONS.documents,
              () => navigate('documents', 'documents'),
              view === 'documents')}
          </nav>

        </div>

        <div className="sidebar-content" data-slot="sidebar-content"
          aria-hidden={!open || undefined} inert={!open}>
          {historyStatus === 'loading' ? (
            <div className="reload-history" role="status" aria-label="Loading chat history">
              <span className="reload-placeholder reload-line short" />
              <span className="reload-placeholder reload-line" />
              <span className="reload-placeholder reload-line" />
            </div>
          ) : historyStatus === 'error' ? (
            <p className="no-chats-sidebar">Could not load chat history. <button type="button" onClick={onRetryHistory}>Retry</button></p>
          ) : groups.length === 0 ? (
            <p className="no-chats-sidebar">
              No chat history yet
            </p>
          ) : groups.map((group) => (
            <section key={group.label} className="sidebar-section" aria-label={group.label}>
              <h3>{group.label}</h3>
              <div className="sidebar-chats">
                {group.chats.map((chat) => (
                  <div
                    key={chat.id}
                    className={`sidebar-chat-item${view === 'home' && currentChatId === chat.id ? ' active' : ''}`}
                  >
                    {renamingId === chat.id ? (
                      <form
                        className="sidebar-rename-form"
                        onSubmit={(e) => { e.preventDefault(); submitRename(chat); }}
                      >
                        <input
                          aria-label={`Rename ${chat.title}`}
                          value={renameValue}
                          autoFocus
                          onChange={(e) => setRenameValue(e.target.value)}
                          onBlur={() => submitRename(chat)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') setRenamingId(null);
                          }}
                        />
                      </form>
                    ) : (
                      <button
                        type="button"
                        className="sidebar-chat-main"
                        aria-current={view === 'home' && currentChatId === chat.id ? 'page' : undefined}
                        title={chat.title}
                        onClick={() => { setActiveNav(null); onLoadChat(chat.id); }}
                      >
                        <span className="sidebar-chat-icon" aria-hidden="true">{ICONS.message}</span>
                        <span className="sidebar-chat-title">{chat.title}</span>
                      </button>
                    )}
                    <span className="sidebar-chat-overflow">
                      <button
                        type="button"
                        className="sidebar-chat-menu-btn"
                        aria-label={`Chat actions for ${chat.title}`}
                        aria-haspopup="menu"
                        aria-expanded={menuChatId === chat.id}
                        onClick={() => setMenuChatId(menuChatId === chat.id ? null : chat.id)}
                      >
                        {ICONS.ellipsis}
                      </button>
                      {menuChatId === chat.id && (
                        <span className="sidebar-dropdown sidebar-chat-menu" role="menu">
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setMenuChatId(null);
                              setRenameValue(chat.title);
                              setRenamingId(chat.id);
                            }}
                          >
                            <span className="sidebar-nav-icon" aria-hidden="true">{ICONS.rename}</span>
                            Rename
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            className="destructive"
                            onClick={() => {
                              setMenuChatId(null);
                              if (confirm('Delete this chat?')) onDeleteChat(chat.id);
                            }}
                          >
                            <span className="sidebar-nav-icon" aria-hidden="true">{ICONS.trash}</span>
                            Delete
                          </button>
                        </span>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>

        <div className="sidebar-footer" data-slot="sidebar-footer">
          <nav className="sidebar-nav" aria-label="Account">
            {navButton('settings', 'Settings', ICONS.settings,
              () => navigate('settings', 'settings'), view === 'settings')}
            {navButton('help', 'Help', ICONS.help,
              () => navigate('help', 'help'), view === 'help')}
            <button
              type="button"
              className="sidebar-nav-item sidebar-theme-toggle"
              aria-label={resolved === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-pressed={resolved === 'dark'}
              data-tooltip={open ? undefined : (resolved === 'dark' ? 'Light mode' : 'Dark mode')}
              onClick={() => chooseTheme(resolved === 'dark' ? 'light' : 'dark')}
            >
              <span className="sidebar-nav-icon" aria-hidden="true">
                {resolved === 'dark' ? ICONS.sun : ICONS.moon}
              </span>
              <span className="sidebar-label">{resolved === 'dark' ? 'Light mode' : 'Dark mode'}</span>
            </button>
          </nav>
          <div className="sidebar-footer-divider" role="separator" />

          <div className="sidebar-account-wrap">
            <button
              ref={accountTriggerRef}
              type="button"
              className={`sidebar-account${accountOpen ? ' active' : ''}`}
              aria-label="Account menu"
              aria-haspopup="dialog"
              aria-expanded={accountOpen}
              data-tooltip={!accountOpen && (!open || accountNameTruncated) ? userDisplayName : undefined}
              onPointerEnter={measureAccountName}
              onFocus={measureAccountName}
              onClick={() => {
                // Position before opening so the first painted frame
                // is already above the footer, not unpositioned.
                if (!accountOpen) positionAccountPopover();
                setAccountOpen(!accountOpen);
              }}
            >
              {avatarUrl ? (
                <img className="sidebar-avatar sidebar-avatar-image" src={avatarUrl} alt="" />
              ) : (
                <span className="sidebar-avatar" aria-hidden="true">{initials}</span>
              )}
              <span className="sidebar-label sidebar-account-text">
                <span ref={accountNameRef} className="user-name-sidebar">{userDisplayName}</span>
                <span className="sidebar-account-tokens">{selectionPending ? <span className="reload-placeholder reload-tokens" role="status" aria-label="Document token usage unavailable" /> : tokenSummary}</span>
              </span>
              <span className="sidebar-label sidebar-account-chevron" aria-hidden="true">
                {ICONS.chevrons}
              </span>
            </button>

            {accountOpen && createPortal(
              <div
                ref={accountPopoverRef}
                className="account-popover"
                role="dialog"
                aria-modal="false"
                aria-label="Account"
                style={accountPos ? {
                  left: accountPos.left,
                  bottom: accountPos.bottom,
                  width: accountPos.width,
                  maxHeight: accountPos.maxHeight,
                } : undefined}
              >
                <div className="account-popover-head">
                  {avatarUrl ? (
                    <img className="account-popover-avatar account-avatar-image" src={avatarUrl} alt="" />
                  ) : (
                    <span className="account-popover-avatar" aria-hidden="true">{initials}</span>
                  )}
                  <span className="account-popover-identity">
                    <span className="account-popover-name" title={userDisplayName}>{userDisplayName}</span>
                    <span className="account-popover-subtitle">Personal account</span>
                  </span>
                </div>
                <div className="account-popover-separator" role="separator" />
                <section className="account-context" aria-labelledby="account-context-heading">
                  <div className="account-context-heading-row">
                    <h3 id="account-context-heading">Document context</h3>
                    <span className="account-info-wrap">
                      <button
                        type="button"
                        className="account-info-button"
                        aria-label="About document context"
                        aria-describedby="account-context-tooltip"
                      >
                        {ICONS.info}
                      </button>
                      <span className="account-info-tooltip" id="account-context-tooltip" role="tooltip">
                        Estimated tokens in documents selected for the current conversation.
                        DocChat retrieves relevant sections when generating an answer.
                        This is a document selection limit, not a monthly account allowance.
                      </span>
                    </span>
                  </div>
                  <p className="account-context-count">
                    <span className="account-context-current">{formatTokenCount(context.tokens)}</span>
                    {context.limit && (
                      <span className="account-context-limit">
                        {' / '}{formatTokenCount(context.limit)} tokens
                      </span>
                    )}
                    {!context.limit && <span className="account-context-limit"> tokens</span>}
                  </p>
                  {context.limit && (
                    <div
                      className={`account-context-progress${context.isNearLimit || context.isOverLimit ? ' warning' : ''}`}
                      role="progressbar"
                      aria-label="Document context used"
                      aria-valuemin={0}
                      aria-valuemax={context.limit}
                      aria-valuenow={Math.min(context.tokens, context.limit)}
                      aria-valuetext={context.isEmpty
                        ? 'No documents selected'
                        : `${context.percentLabel} of document context limit`}
                    >
                      <span style={{ width: `${context.progressPercent}%` }} />
                    </div>
                  )}
                  <p className={`account-context-note${context.isNearLimit || context.isOverLimit ? ' warning' : ''}`}>
                    {context.isEmpty
                      ? 'No documents selected'
                      : context.isOverLimit
                        ? `${context.percentLabel} of document context limit. Selection is over the limit.`
                        : context.isNearLimit
                          ? `${context.percentLabel} of document context limit. Approaching the limit.`
                          : context.percentLabel
                            ? `${context.percentLabel} of document context limit`
                            : 'Estimated from selected documents'}
                  </p>
                </section>
                <div className="account-popover-separator" role="separator" />
                <div className="account-popover-actions">
                  <button type="button" onClick={() => openSettingsTab('account')}>
                    <span className="account-action-icon" aria-hidden="true">{ICONS.userRound}</span>
                    <span>Manage account</span>
                    <span className="account-action-chevron" aria-hidden="true">{ICONS.chevronRight}</span>
                  </button>
                  <button type="button" onClick={() => openSettingsTab('privacy')}>
                    <span className="account-action-icon" aria-hidden="true">{ICONS.shield}</span>
                    <span>Data &amp; privacy</span>
                    <span className="account-action-chevron" aria-hidden="true">{ICONS.chevronRight}</span>
                  </button>
                </div>
                <div className="account-popover-separator" role="separator" />
                <div className="account-popover-actions">
                  <button type="button" disabled={signingOut} aria-busy={signingOut || undefined} onClick={signOut}>
                    <span className="account-action-icon" aria-hidden="true">
                      {signingOut ? ICONS.loader : ICONS.logOut}
                    </span>
                    <span>{signingOut ? 'Signing out' : 'Sign out'}</span>
                  </button>
                </div>
                {signOutError && <p className="account-popover-error" role="alert">{signOutError}</p>}
              </div>,
              document.body
            )}
          </div>
        </div>
      </aside>
      {searchOpen && createPortal(
        <div
          className={`chat-search-overlay${searchClosing ? ' closing' : ''}`}
          onMouseDown={(e) => { if (e.target === e.currentTarget) closeSearch(); }}
        >
          <div
            ref={searchDialogRef}
            className={`chat-search-dialog${searchClosing ? ' closing' : ''}`}
            role="dialog"
            aria-modal="true"
            aria-label="Search chats"
            onKeyDown={onSearchDialogKeyDown}
          >
            <div className="chat-search-header">
              <span className="chat-search-header-icon" aria-hidden="true">{ICONS.search}</span>
              <input
                ref={searchRef}
                type="search"
                role="combobox"
                aria-label="Search chat history"
                aria-expanded="true"
                aria-controls={searchListId}
                aria-autocomplete="list"
                aria-activedescendant={
                  searchResults.length ? searchOptionId(activeSearch) : undefined
                }
                placeholder="Search chats"
                autoComplete="off"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveSearchIndex(0);
                }}
              />
              <button
                type="button"
                className="chat-search-close"
                aria-label="Close search"
                onClick={() => closeSearch()}
              >
                {ICONS.x}
              </button>
            </div>
            <div className="chat-search-body" style={searchBodyHeight == null ? undefined : { height: `${searchBodyHeight}px` }}>
              <div className="chat-search-body-inner" ref={searchBodyInnerRef}>
              {historyStatus === 'loading' ? (
                <p className="chat-search-empty" role="status">Loading chat history…</p>
              ) : historyStatus === 'error' ? (
                <p className="chat-search-empty" role="alert">
                  Could not load chat history.{' '}
                  <button type="button" className="chat-search-retry" onClick={onRetryHistory}>
                    Retry
                  </button>
                </p>
              ) : searchResults.length === 0 ? (
                <p className="chat-search-empty">
                  {searchQuery ? 'No chats match your search.' : 'No chat history yet'}
                </p>
              ) : (
                <>
                  <p className="chat-search-heading" aria-hidden="true">
                    {searchQuery ? 'Results' : 'Recent'}
                  </p>
                  <div
                    id={searchListId}
                    className="chat-search-list"
                    role="listbox"
                    aria-label={searchQuery ? 'Search results' : 'Recent chats'}
                  >
                    {searchResults.map((chat, index) => (
                      <div
                        key={chat.id}
                        id={searchOptionId(index)}
                        role="option"
                        aria-selected={index === activeSearch}
                        className={`chat-search-item${index === activeSearch ? ' active' : ''}${view === 'home' && currentChatId === chat.id ? ' current' : ''}`}
                        title={chat.title}
                        onMouseEnter={() => setActiveSearchIndex(index)}
                        onClick={() => selectSearchChat(chat)}
                      >
                        <span className="chat-search-item-icon" aria-hidden="true">{ICONS.message}</span>
                        <span className="chat-search-item-title">{chat.title}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}

export default Sidebar;
