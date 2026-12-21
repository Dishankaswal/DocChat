// Rendering shell for the signed-in chat. State and side effects
// live in useDocChat; Supabase queries live in the data layer.
import { useEffect, useRef, useState } from 'react';
import { initialTheme } from '../utils/theme';
import { GEMINI_TOKEN_LIMIT, useDocChat } from '../hooks/useDocChat';
import Sidebar from './chat/Sidebar';
import MessageList from './chat/MessageList';
import Composer from './chat/Composer';
import { DocumentsPanel, HelpPanel, SettingsPanel } from './chat/AppPanels';

function ChatInterface({ userId, onLogout, userEmail, onReady }) {
  const chat = useDocChat(userId);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [view, setView] = useState('home');
  const [theme, setTheme] = useState(initialTheme);
  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('docchat-theme', theme);
  }, [theme]);

  // Keyboard shortcuts: Cmd/Ctrl+K new chat, Cmd/Ctrl+/ focus input,
  // Cmd/Ctrl+Shift+L toggle theme.
  const { newChat } = chat;
  useEffect(() => {
    const onKey = (e) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      if (e.key.toLowerCase() === 'k') {
        e.preventDefault();
        newChat();
      } else if (e.key === '/') {
        e.preventDefault();
        textareaRef.current?.focus();
      } else if (e.shiftKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [newChat]);

  useEffect(() => {
    if (!chat.initialLoading) onReady?.();
  }, [chat.initialLoading, onReady]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chat.messages]);

  return (
    <div className="fullscreen-chat">
      <Sidebar
        open={sidebarOpen}
        chats={chat.chats}
        currentChatId={chat.currentChatId}
        files={chat.files}
        selectedFiles={chat.selectedFiles}
        selectedTokens={chat.selectedTokens}
        wouldExceedLimit={chat.wouldExceedLimit}
        indexedIds={chat.indexedIds}
        indexingId={chat.indexingId}
        uploadProgress={chat.uploadProgress}
        userEmail={userEmail}
        view={view}
        onNavigate={(next) => { setView(next); if (window.innerWidth <= 768) setSidebarOpen(false); }}
        onNewChat={chat.newChat}
        onLoadChat={chat.loadChat}
        onDeleteChat={chat.deleteChat}
        onToggleFile={chat.toggleFileSelection}
        onIndexFile={chat.indexFile}
        onDeleteFile={chat.deleteFile}
        onUploadFile={chat.uploadFile}
        onRetryFile={chat.retryFile}
      />

      <div className="chat-main-area">
        <div className="chat-topbar">
          <button
            type="button"
            className="sidebar-toggle"
            aria-label={sidebarOpen ? 'Close sidebar' : 'Open sidebar'}
            aria-expanded={sidebarOpen}
            onClick={() => setSidebarOpen(!sidebarOpen)}
          >
            ☰
          </button>
          <button
            type="button"
            className="theme-toggle"
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            title="Toggle theme (Ctrl+Shift+L)"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          >
            {theme === 'dark' ? '☀' : '☾'}
          </button>
          {chat.toast && (
            <div className="toast" role="status" aria-live="polite">
              {chat.toast}
            </div>
          )}
          {chat.selectedFiles.length > 0 && (
            <div className="topbar-info">
              <div className="selected-chips" aria-label="Selected documents">
                {chat.files
                  .filter((file) => chat.selectedFiles.includes(file.id))
                  .map((file) => (
                    <span key={file.id} className="document-chip">
                      <span className="document-chip-name">{file.file_name}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${file.file_name} from this chat`}
                        onClick={() => chat.toggleFileSelection(file.id)}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                <button
                  type="button"
                  className="clear-selection-btn"
                  onClick={() => chat.setSelectedFiles([])}
                >
                  Clear all
                </button>
              </div>
              <span className="selected-tokens-badge">
                {chat.selectedTokens.toLocaleString()} /{' '}
                {GEMINI_TOKEN_LIMIT.toLocaleString()} tokens
              </span>
            </div>
          )}
        </div>

        {view === 'documents' ? (
          <div className="chat-messages-area app-panel-scroll">
            <DocumentsPanel
              files={chat.files}
              selectedFiles={chat.selectedFiles}
              indexedIds={chat.indexedIds}
              indexingId={chat.indexingId}
              uploadProgress={chat.uploadProgress}
              wouldExceedLimit={chat.wouldExceedLimit}
              onToggleFile={chat.toggleFileSelection}
              onIndexFile={chat.indexFile}
              onDeleteFile={chat.deleteFile}
              onUploadFile={chat.uploadFile}
              onRetryFile={chat.retryFile}
              onOpenChat={() => setView('home')}
            />
          </div>
        ) : view === 'help' ? (
          <div className="chat-messages-area app-panel-scroll">
            <HelpPanel
              onOpenChat={() => setView('home')}
              onOpenDocuments={() => setView('documents')}
            />
          </div>
        ) : view === 'settings' ? (
          <div className="chat-messages-area app-panel-scroll">
            <SettingsPanel
              userEmail={userEmail}
              theme={theme}
              onToggleTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              onLogout={onLogout}
            />
          </div>
        ) : (
          <>
        <div className="chat-messages-area">
          <MessageList
            messages={chat.messages}
            files={chat.files}
            selectedFiles={chat.selectedFiles}
            loading={chat.loading}
            copiedIndex={chat.copiedIndex}
            messagesEndRef={messagesEndRef}
            onSendPrompt={chat.sendMessage}
            onCopy={chat.copyAnswer}
            onRegenerate={chat.regenerateLastAnswer}
          />
        </div>

        <Composer
          ref={textareaRef}
          input={chat.input}
          loading={chat.loading}
          failedQuestion={chat.failedQuestion}
          lastRole={chat.messages[chat.messages.length - 1]?.role}
          onInput={chat.setInput}
          onSend={() => chat.sendMessage()}
          onStop={chat.stopGenerating}
          onRetry={(question, regenerate) =>
            chat.sendMessage(question, { regenerate })
          }
        />
          </>
        )}
      </div>
    </div>
  );
}

export default ChatInterface;
