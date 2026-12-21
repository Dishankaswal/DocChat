import { ACCEPTED_FILE_TYPES } from '../../utils/fileValidation';
import { fileTokenEstimate } from '../../data/docchatRepository';
import { GEMINI_TOKEN_LIMIT } from '../../hooks/useDocChat';
import PrivacyNotice from '../PrivacyNotice';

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
  userEmail,
  onNewChat,
  onLoadChat,
  onDeleteChat,
  onToggleFile,
  onIndexFile,
  onDeleteFile,
  onUploadFile,
  onLogout,
}) {
  const tokenPercent = Math.min((selectedTokens / GEMINI_TOKEN_LIMIT) * 100, 100);
  return (
    <div className={`chat-sidebar ${open ? 'open' : 'closed'}`}>
      <div className="sidebar-header">
        <button className="new-chat-btn" onClick={onNewChat}>
          <span>+</span> New chat
        </button>
      </div>

      <div className="sidebar-content">
        <div className="sidebar-section">
          <h3>Recent Chats</h3>
          <div className="sidebar-chats">
            {chats.length === 0 ? (
              <p className="no-chats-sidebar">No chat history yet</p>
            ) : (
              chats.map((chat) => (
                <div
                  key={chat.id}
                  className={`sidebar-chat-item ${currentChatId === chat.id ? 'active' : ''}`}
                  onClick={() => onLoadChat(chat.id)}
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
        <PrivacyNotice className="privacy-notice-sidebar" />
        <div className="user-info-sidebar">
          <div className="user-email-sidebar">{userEmail}</div>
          <button className="logout-btn-sidebar" onClick={onLogout}>
            Logout
          </button>
        </div>
      </div>
    </div>
  );
}

export default Sidebar;
