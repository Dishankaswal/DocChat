import { useState } from 'react';
import { GEMINI_TOKEN_LIMIT } from '../../hooks/useDocChat';

const NAV_ICONS = {
  home: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" /></svg>,
  documents: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l5 5v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zm6 1.5V9h4.5zM9 13h6v2H9zm0 4h6v2H9z" /></svg>,
  help: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm.1 13.6a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5zM12 6.5c1.9 0 3.2 1.1 3.2 2.8 0 2.3-2.7 2.5-2.7 4.2h-2c0-2.8 2.7-3 2.7-4.2 0-.6-.5-1-1.2-1s-1.2.4-1.3 1.1H8.6c.1-1.8 1.5-2.9 3.4-2.9z" /></svg>,
  settings: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.4 13a7.5 7.5 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-1.7-1L14.9 3h-4l-.4 2.6a7.6 7.6 0 0 0-1.7 1l-2.4-1-2 3.4L6.4 11a7.5 7.5 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 1.7 1l.4 2.6h4l.4-2.6a7.6 7.6 0 0 0 1.7-1l2.4 1 2-3.4zM12.9 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z" /></svg>,
};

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
  onDeleteChat,
  onCollapse,
}) {
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuChatId, setMenuChatId] = useState(null);
  const visibleChats = chats.filter((c) => c.title.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div className={`chat-sidebar ${open ? 'open' : 'closed'}`}>
      <div className="sidebar-header">
        <div className="sidebar-brand-row"><div className="sidebar-brand"><span className="sidebar-brand-icon" aria-hidden="true">▤</span><span>DocChat<small>Only you</small></span></div><button type="button" className="sidebar-collapse-btn" aria-label="Collapse sidebar" onClick={onCollapse}>‹</button></div>
        <button className="new-chat-btn" onClick={() => { onNewChat(); onNavigate('home'); }}>
          <span>+</span> New chat
        </button>
        <nav className="sidebar-nav" aria-label="App">
          {[
            ['documents', NAV_ICONS.documents, 'Documents'],
          ].map(([key, icon, label]) => (
            <button
              key={key}
              type="button"
              className={view === key ? 'active' : ''}
              aria-current={view === key ? 'page' : undefined}
              onClick={() => onNavigate(key)}
            >
              <span className="sidebar-nav-icon" aria-hidden="true">{icon}</span> {label}
            </button>
          ))}
        </nav>
      </div>

      <div className="sidebar-content">
        <div className="sidebar-section">
          <div className="sidebar-chats-head"><h3>Chats</h3><button type="button" className="sidebar-search-toggle" aria-label="Open chat search" aria-expanded={searchOpen} onClick={() => setSearchOpen(!searchOpen)}>⌕</button></div>
          {searchOpen && <div className="sidebar-chat-search"><span aria-hidden="true">⌕</span><input type="search" aria-label="Search chats" placeholder="Search chats" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus /></div>}
          <div className="sidebar-chats">
            {visibleChats.length === 0 ? (
              <p className="no-chats-sidebar">{chats.length ? 'No chats match your search.' : 'No chat history yet'}</p>
            ) : (
              visibleChats.map((chat) => (
                <div
                  key={chat.id}
                  className={`sidebar-chat-item ${currentChatId === chat.id ? 'active' : ''}`}
                  onClick={() => { onLoadChat(chat.id); onNavigate('home'); }}
                >
                  <div className="sidebar-chat-info">
                    <div className="sidebar-chat-title">{chat.title}</div>
                  </div>
                  <span className="sidebar-chat-overflow">
                    <button
                      type="button"
                      className="delete-chat-btn"
                      aria-label={`Chat actions for ${chat.title}`}
                      aria-haspopup="menu"
                      aria-expanded={menuChatId === chat.id}
                      onClick={(e) => { e.stopPropagation(); setMenuChatId(menuChatId === chat.id ? null : chat.id); }}
                    >⋮</button>
                    {menuChatId === chat.id && (
                      <span className="sidebar-chat-menu" role="menu">
                        <button type="button" role="menuitem" onClick={(e) => {
                          e.stopPropagation(); setMenuChatId(null);
                          if (confirm('Delete this chat?')) onDeleteChat(chat.id);
                        }}>Delete chat</button>
                      </span>
                    )}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

      </div>

      <div className="sidebar-footer">
        <button
          type="button"
          className="sidebar-account"
          onClick={() => onNavigate('settings')}
          aria-label="Open settings"
        >
          <span className="sidebar-avatar" aria-hidden="true">
            {(userDisplayName || 'DocChat').split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}
          </span>
          <span className="sidebar-account-text">
            <span className="user-name-sidebar">{userDisplayName}</span>
            <span className="sidebar-account-tokens">{selectedTokens.toLocaleString()} / {GEMINI_TOKEN_LIMIT.toLocaleString()} tokens</span>
          </span>
        </button>
        <button type="button" className={`sidebar-settings-row${view === 'settings' ? ' active' : ''}`} onClick={() => onNavigate('settings')}><span className="sidebar-nav-icon" aria-hidden="true">{NAV_ICONS.settings}</span> Settings</button>
        <button type="button" className={`sidebar-settings-row sidebar-help-row${view === 'help' ? ' active' : ''}`} onClick={() => onNavigate('help')}><span className="sidebar-nav-icon" aria-hidden="true">{NAV_ICONS.help}</span> Help</button>
      </div>
    </div>
  );
}

export default Sidebar;
