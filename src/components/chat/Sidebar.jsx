import { ACCEPTED_FILE_TYPES } from '../../utils/fileValidation';
import { fileTokenEstimate } from '../../data/docchatRepository';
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
  files,
  selectedFiles,
  selectedTokens,
  wouldExceedLimit,
  indexedIds,
  indexingId,
  uploadProgress,
  userDisplayName,
  view,
  onNavigate,
  onNewChat,
  onLoadChat,
  onDeleteChat,
  onToggleFile,
  onIndexFile,
  onDeleteFile,
  onUploadFile,
  onRetryFile,
}) {
  const tokenPercent = Math.min((selectedTokens / GEMINI_TOKEN_LIMIT) * 100, 100);
  return (
    <div className={`chat-sidebar ${open ? 'open' : 'closed'}`}>
      <div className="sidebar-header">
        <div className="sidebar-brand"><span className="sidebar-brand-icon" aria-hidden="true">▤</span> DocChat</div>
        <button className="new-chat-btn" onClick={() => { onNewChat(); onNavigate('home'); }}>
          <span>+</span> New chat
        </button>
        <nav className="sidebar-nav" aria-label="App">
          {[
            ['home', NAV_ICONS.home, 'Chats'],
            ['documents', NAV_ICONS.documents, 'Documents'],
            ['help', NAV_ICONS.help, 'Help'],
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

        <div className="sidebar-section">
          <h3>Your Documents</h3>
          <div className="upload-section-sidebar">
            <input
              type="file"
              id="file-upload-input"
              onChange={(e) => {
                const file = e.target.files[0];
                e.target.value = '';
                if (file) onUploadFile(file);
              }}
              accept={ACCEPTED_FILE_TYPES}
              style={{ display: 'none' }}
            />
            <label htmlFor="file-upload-input" className="upload-btn-sidebar">
              📎 Upload File
            </label>
            {uploadProgress && (
              <div className="upload-progress" role="status" aria-live="polite">
                {uploadProgress}
              </div>
            )}
          </div>
          <div className="sidebar-files">
            {files.length === 0 ? (
              <p className="no-files-sidebar">No files uploaded yet</p>
            ) : (
              files.map((file) => {
                const isSelected = selectedFiles.includes(file.id);
                const canSelect = isSelected || !wouldExceedLimit(file.id);
                return (
                  <div
                    key={file.id}
                    className={`sidebar-file-item ${isSelected ? 'selected' : ''} ${!canSelect ? 'disabled' : ''}`}
                  >
                    <input
                      type="checkbox"
                      aria-label={`Select document ${file.file_name}`}
                      checked={isSelected}
                      onChange={() => onToggleFile(file.id)}
                      disabled={!canSelect && !isSelected}
                    />
                    <div
                      className="sidebar-file-info"
                      onClick={() => canSelect && onToggleFile(file.id)}
                    >
                      <div className="sidebar-file-name">{file.file_name}</div>
                      <div className="sidebar-file-meta">
                        <span className="sidebar-file-size">
                          {(file.file_size / 1024).toFixed(1)} KB
                        </span>
                        <span className="sidebar-file-tokens">
                          {fileTokenEstimate(file).toLocaleString()} tokens
                        </span>
                        {file.ingestion_status && file.ingestion_status !== 'ready' && (
                          <span className="sidebar-file-tokens" title={file.ingestion_error || ''}>
                            {file.ingestion_status === 'failed' ? '⚠ failed' : `⏳ ${file.ingestion_status}`}
                          </span>
                        )}
                        {file.page_count ? (
                          <span className="sidebar-file-tokens">{file.page_count} pages</span>
                        ) : null}
                        {file.index_truncated && (
                          <span
                            className="sidebar-file-tokens"
                            title="Only the first sections are indexed for semantic search"
                          >
                            ⚠ truncated
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="index-file-btn"
                      aria-label={`Index ${file.file_name} for semantic search`}
                      title={
                        indexedIds.includes(file.id)
                          ? 'Indexed for semantic search'
                          : 'Index for semantic search'
                      }
                      disabled={indexingId === file.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        onIndexFile(file.id);
                      }}
                    >
                      {indexingId === file.id
                        ? '…'
                        : indexedIds.includes(file.id)
                          ? '✓'
                          : '⌕'}
                    </button>
                    {file.ingestion_status === 'failed' && file.storage_path && (
                      <button
                        type="button"
                        className="index-file-btn"
                        aria-label={`Retry processing ${file.file_name}`}
                        title="Retry processing from stored original"
                        onClick={(e) => { e.stopPropagation(); onRetryFile(file); }}
                      >
                        ↻
                      </button>
                    )}
                    <button
                      type="button"
                      className="delete-file-btn"
                      aria-label={`Delete document ${file.file_name}`}
                      title="Delete document"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (confirm('Delete this file?')) onDeleteFile(file.id);
                      }}
                    >
                      ×
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {files.length > 0 && (
            <div className="token-usage-display">
              <div className="token-usage-bar-container">
                <div
                  className="token-usage-bar"
                  style={{
                    width: `${tokenPercent}%`,
                    backgroundColor:
                      selectedTokens > GEMINI_TOKEN_LIMIT * 0.9
                        ? '#e74c3c'
                        : selectedTokens > GEMINI_TOKEN_LIMIT * 0.7
                          ? '#f39c12'
                          : '#27ae60',
                  }}
                />
              </div>
              <div className="token-usage-text">
                <span className="token-current">{selectedTokens.toLocaleString()}</span>
                <span className="token-separator">/</span>
                <span className="token-limit">{GEMINI_TOKEN_LIMIT.toLocaleString()}</span>
                <span className="token-label">tokens</span>
              </div>
              {selectedTokens > GEMINI_TOKEN_LIMIT * 0.9 && (
                <div className="token-warning">⚠️ Approaching token limit</div>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="sidebar-footer">
        <button
          type="button"
          className={`sidebar-settings-link ${view === 'settings' ? 'active' : ''}`}
          aria-current={view === 'settings' ? 'page' : undefined}
          onClick={() => onNavigate('settings')}
        >
          <span className="sidebar-nav-icon" aria-hidden="true">{NAV_ICONS.settings}</span> Settings
        </button>
        <button
          type="button"
          className="sidebar-account"
          onClick={() => onNavigate('settings')}
          aria-label="Open settings"
        >
          <span className="sidebar-avatar" aria-hidden="true">
            {(userDisplayName || 'D').slice(0, 1).toUpperCase()}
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
