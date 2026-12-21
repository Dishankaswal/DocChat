// Minimalist sidebar following the official shadcn/ui sidebar
// pattern (header, menu, grouped menu sections, footer, icon-only
// collapsed state), implemented with plain React because DocChat has
// no Tailwind/shadcn stack. Icons are Lucide-style inline SVGs so no
// dependency is added. All colours come from semantic theme tokens.
import { useEffect, useMemo, useRef, useState } from 'react';
import { GEMINI_TOKEN_LIMIT } from '../../hooks/useDocChat';
import { resolvedTheme, setThemePreference, storedThemePreference } from '../../utils/theme';

const iconProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
};

const ICONS = {
  panel: <svg {...iconProps}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /></svg>,
  logo: <svg {...iconProps}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 17h4" /></svg>,
  newChat: <svg {...iconProps}><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>,
  search: <svg {...iconProps}><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>,
  documents: <svg {...iconProps}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></svg>,
  knowledge: <svg {...iconProps}><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4a2 2 0 0 0-2-2H6.5A2.5 2.5 0 0 0 4 4.5z" /><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" /></svg>,
  settings: <svg {...iconProps}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.9 2.9l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.2a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.9-2.9l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.2a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.9-2.9l.1.1a1.7 1.7 0 0 0 1.9.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.2a1.7 1.7 0 0 0 1 1.5h0a1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.9 2.9l-.1.1a1.7 1.7 0 0 0-.3 1.9v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.2a1.7 1.7 0 0 0-1.4 1z" /></svg>,
  help: <svg {...iconProps}><circle cx="12" cy="12" r="9" /><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2.6-3 4" /><path d="M12 17h.01" /></svg>,
  ellipsis: <svg {...iconProps}><circle cx="5" cy="12" r="1" fill="currentColor" /><circle cx="12" cy="12" r="1" fill="currentColor" /><circle cx="19" cy="12" r="1" fill="currentColor" /></svg>,
  rename: <svg {...iconProps}><path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" /></svg>,
  trash: <svg {...iconProps}><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m3 0-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /></svg>,
  sun: <svg {...iconProps}><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>,
  moon: <svg {...iconProps}><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>,
  monitor: <svg {...iconProps}><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></svg>,
  chevrons: <svg {...iconProps}><path d="m7 9 5-5 5 5M7 15l5 5 5-5" /></svg>,
  check: <svg {...iconProps}><path d="M20 6 9 17l-5-5" /></svg>,
};

export const CHAT_GROUPS = ['Today', 'Yesterday', 'Previous 7 Days', 'Previous 30 Days', 'Older'];

export function chatGroupLabel(updatedAt, now = new Date()) {
  const date = new Date(updatedAt);
  if (Number.isNaN(date.getTime())) return 'Older';
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const days = Math.round((startOfDay(now) - startOfDay(date)) / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days <= 7) return 'Previous 7 Days';
  if (days <= 30) return 'Previous 30 Days';
  return 'Older';
}

export function groupChats(chats, now = new Date()) {
  const groups = new Map(CHAT_GROUPS.map((label) => [label, []]));
  for (const chat of chats) groups.get(chatGroupLabel(chat.updated_at, now)).push(chat);
  return CHAT_GROUPS
    .map((label) => ({ label, chats: groups.get(label) }))
    .filter((group) => group.chats.length > 0);
}

function Sidebar({
  open,
  chats,
  currentChatId,
  selectedTokens,
  userDisplayName,
  view,
  onNavigate,
  onNewChat,
  onLoadChat,
  onRenameChat,
  onDeleteChat,
  onCollapse,
  onExpand,
  onOpenKnowledge,
}) {
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuChatId, setMenuChatId] = useState(null);
  const [renamingId, setRenamingId] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  const [accountOpen, setAccountOpen] = useState(false);
  const [theme, setTheme] = useState(() => storedThemePreference());
  const [resolved, setResolved] = useState(() => resolvedTheme());
  const [activeNav, setActiveNav] = useState(null);
  const searchRef = useRef(null);
  const rootRef = useRef(null);

  const visibleChats = chats.filter((c) =>
    c.title.toLowerCase().includes(query.trim().toLowerCase())
  );
  const groups = useMemo(() => groupChats(visibleChats), [visibleChats]);
  const initials = (userDisplayName || 'DocChat')
    .split(/\s+/).filter(Boolean).slice(0, 2)
    .map((part) => part[0]).join('').toUpperCase();

  // Close menus on outside click or Escape, like shadcn dropdowns.
  useEffect(() => {
    if (!menuChatId && !accountOpen) return undefined;
    const onPointer = (e) => {
      if (!rootRef.current?.contains(e.target)) {
        setMenuChatId(null);
        setAccountOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setMenuChatId(null);
        setAccountOpen(false);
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
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    const sync = () => setResolved(resolvedTheme());
    media?.addEventListener?.('change', sync);
    return () => media?.removeEventListener?.('change', sync);
  }, []);

  const chooseTheme = (value) => {
    setTheme(setThemePreference(value));
    setResolved(resolvedTheme());
  };

  useEffect(() => {
    if (open && searchOpen) searchRef.current?.focus();
  }, [open, searchOpen]);

  const handleSearchNav = () => {
    setActiveNav('search');
    if (!open) onExpand?.();
    setSearchOpen(true);
  };

  const navigate = (next, navKey) => {
    setActiveNav(navKey);
    setAccountOpen(false);
    onNavigate(next);
  };

  const submitRename = async (chat) => {
    const title = renameValue.trim();
    setRenamingId(null);
    if (title && title !== chat.title) await onRenameChat?.(chat.id, title);
  };

  const navButton = (key, label, icon, onClick, isActive) => (
    <button
      type="button"
      className={`sidebar-nav-item${isActive ? ' active' : ''}`}
      aria-label={label}
      aria-current={isActive ? 'page' : undefined}
      data-tooltip={open ? undefined : label}
      onClick={onClick}
    >
      <span className="sidebar-nav-icon" aria-hidden="true">{icon}</span>
      <span className="sidebar-label">{label}</span>
    </button>
  );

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
        className={`chat-sidebar minimalist-sidebar ${open ? 'open' : 'closed collapsed'}`}
        aria-label="Sidebar"
      >
        <div className="sidebar-header" data-slot="sidebar-header">
          <div className="sidebar-brand-row">
            <div className="sidebar-brand">
              <span className="sidebar-brand-icon" aria-hidden="true">{ICONS.logo}</span>
              <span className="sidebar-label sidebar-brand-text">
                <span className="sidebar-brand-name">DocChat</span>
                <span className="sidebar-workspace-subtitle">Personal workspace</span>
              </span>
            </div>
            <button
              type="button"
              className="sidebar-collapse-btn"
              aria-label={open ? 'Collapse sidebar' : 'Expand sidebar'}
              aria-expanded={open}
              data-tooltip={open ? undefined : 'Expand sidebar'}
              onClick={open ? onCollapse : onExpand}
            >
              {ICONS.panel}
            </button>
          </div>

          <button
            type="button"
            className="sidebar-new-chat-btn"
            aria-label="New chat"
            data-tooltip={open ? undefined : 'New chat'}
            onClick={() => { setActiveNav(null); onNewChat(); }}
          >
            <span className="sidebar-nav-icon" aria-hidden="true">{ICONS.newChat}</span>
            <span className="sidebar-label">New Chat</span>
          </button>

          <nav className="sidebar-nav" aria-label="Primary">
            {navButton('search', 'Search Chats', ICONS.search, () => handleSearchNav(), activeNav === 'search')}
            {navButton('documents', 'My Documents', ICONS.documents,
              () => navigate('documents', 'documents'),
              view === 'documents' && activeNav !== 'knowledge')}
            {navButton('knowledge', 'Knowledge', ICONS.knowledge,
              () => {
                setActiveNav('knowledge');
                setAccountOpen(false);
                if (onOpenKnowledge) onOpenKnowledge();
                else onNavigate('documents');
              },
              view === 'home' && activeNav === 'knowledge')}
          </nav>

          {open && searchOpen && (
            <div className="sidebar-chat-search">
              <span className="sidebar-nav-icon" aria-hidden="true">{ICONS.search}</span>
              <input
                ref={searchRef}
                type="search"
                aria-label="Search chats"
                placeholder="Search chats"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') { setQuery(''); setSearchOpen(false); }
                }}
              />
            </div>
          )}
        </div>

        <div className="sidebar-content" data-slot="sidebar-content">
          {open && (groups.length === 0 ? (
            <p className="no-chats-sidebar">
              {chats.length ? 'No chats match your search.' : 'No chat history yet'}
            </p>
          ) : groups.map((group) => (
            <section key={group.label} className="sidebar-section" aria-label={group.label}>
              <h3>{group.label}</h3>
              <div className="sidebar-chats">
                {group.chats.map((chat) => (
                  <div
                    key={chat.id}
                    className={`sidebar-chat-item${currentChatId === chat.id ? ' active' : ''}`}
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
                        aria-current={currentChatId === chat.id ? 'page' : undefined}
                        title={chat.title}
                        onClick={() => { setActiveNav(null); onLoadChat(chat.id); }}
                      >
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
          )))}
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
              type="button"
              className="sidebar-account"
              aria-label="Account menu"
              aria-haspopup="menu"
              aria-expanded={accountOpen}
              data-tooltip={open ? undefined : userDisplayName}
              onClick={() => setAccountOpen(!accountOpen)}
            >
              <span className="sidebar-avatar" aria-hidden="true">{initials}</span>
              <span className="sidebar-label sidebar-account-text">
                <span className="user-name-sidebar">{userDisplayName}</span>
                <span className="sidebar-account-tokens">
                  {selectedTokens.toLocaleString()} / {GEMINI_TOKEN_LIMIT.toLocaleString()} tokens
                </span>
              </span>
              <span className="sidebar-label sidebar-account-chevron" aria-hidden="true">
                {ICONS.chevrons}
              </span>
            </button>

            {accountOpen && (
              <div className="sidebar-dropdown sidebar-account-menu" role="menu" aria-label="Account">
                <div className="sidebar-account-menu-head">
                  <span className="sidebar-avatar" aria-hidden="true">{initials}</span>
                  <span className="sidebar-account-text">
                    <span className="user-name-sidebar">{userDisplayName}</span>
                    <span className="sidebar-account-tokens">
                      {selectedTokens.toLocaleString()} / {GEMINI_TOKEN_LIMIT.toLocaleString()} tokens
                    </span>
                  </span>
                </div>
                <div className="sidebar-menu-separator" role="separator" />
                <p className="sidebar-menu-label" id="sidebar-appearance-label">Appearance</p>
                <div role="group" aria-labelledby="sidebar-appearance-label">
                  {[
                    ['light', 'Light', ICONS.sun],
                    ['dark', 'Dark', ICONS.moon],
                    ['system', 'System', ICONS.monitor],
                  ].map(([value, label, icon]) => (
                    <button
                      key={value}
                      type="button"
                      role="menuitemradio"
                      aria-checked={theme === value}
                      onClick={() => chooseTheme(value)}
                    >
                      <span className="sidebar-nav-icon" aria-hidden="true">{icon}</span>
                      {label}
                      {theme === value && (
                        <span className="sidebar-menu-check" aria-hidden="true">{ICONS.check}</span>
                      )}
                    </button>
                  ))}
                </div>
                <div className="sidebar-menu-separator" role="separator" />
                <button type="button" role="menuitem" onClick={() => navigate('settings', 'settings')}>
                  <span className="sidebar-nav-icon" aria-hidden="true">{ICONS.settings}</span>
                  Settings
                </button>
                <button type="button" role="menuitem" onClick={() => navigate('help', 'help')}>
                  <span className="sidebar-nav-icon" aria-hidden="true">{ICONS.help}</span>
                  Help
                </button>
              </div>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}

export default Sidebar;
