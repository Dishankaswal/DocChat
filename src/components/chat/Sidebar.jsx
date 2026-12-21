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
}) {
  return (
    <div className={`chat-sidebar ${open ? 'open' : 'closed'}`}>
      <div className="sidebar-header">
        <div className="sidebar-brand"><span className="sidebar-brand-icon" aria-hidden="true">▤</span> DocChat</div>
        <button className="new-chat-btn" onClick={() => { onNewChat(); onNavigate('home'); }}>
          <span>+</span> New chat
        </button>
        <nav className="sidebar-nav" aria-label="App">
          {[
            ['home', NAV_ICONS.home, 'Home'],
            ['documents', NAV_ICONS.documents, 'Documents'],
            ['help', NAV_ICONS.help, 'Help'],
            ['settings', NAV_ICONS.settings, 'Settings'],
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
          <h3>Current chat</h3>
          <div className="sidebar-chats">
            {chats.length === 0 ? (
              <p className="no-chats-sidebar">No chat history yet</p>
            ) : (
              chats.map((chat) => (
                <div
                  key={chat.id}
                  className={`sidebar-chat-item ${currentChatId === chat.id ? 'active' : ''}`}
                  onClick={() => { onLoadChat(chat.id); onNavigate('home'); }}
                >
                  <div className="sidebar-chat-info">
                    <div className="sidebar-chat-title">{chat.title}</div>
                    <div className="sidebar-chat-date">
                      {new Date(chat.updated_at).toLocaleDateString()}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="delete-chat-btn"
                    aria-label={`Delete chat ${chat.title}`}
                    title="Delete chat"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (confirm('Delete this chat?')) onDeleteChat(chat.id);
                    }}
                  >
                    ×
                  </button>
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
      </div>
    </div>
  );
}

export default Sidebar;
