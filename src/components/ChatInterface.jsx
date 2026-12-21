// Rendering shell for the signed-in chat. State and side effects
// live in useDocChat; Supabase queries live in the data layer.
import { useEffect, useRef, useState } from 'react';
import { initialTheme } from '../utils/theme';
import { GEMINI_TOKEN_LIMIT, useDocChat } from '../hooks/useDocChat';
import Sidebar from './chat/Sidebar';
import MessageList from './chat/MessageList';
import Composer from './chat/Composer';
import DocumentViewer from './chat/DocumentViewer';
import { DocumentsPanel, HelpPanel, NewChatPanel, SettingsPanel } from './chat/AppPanels';

function ChatInterface({ userId, onLogout, userDisplayName, onReady }) {
  const chat = useDocChat(userId);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [view, setView] = useState('home');
  const [viewer, setViewer] = useState(null);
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

  const currentChat = chat.chats.find((c) => c.id === chat.currentChatId);
  const chatTitle = currentChat?.title || (chat.messages.length ? 'Current chat' : 'New chat');
  const openCitation = (citation) => {
    const file = chat.files.find(
      (f) => f.id === (citation.documentId ?? citation.fileId ?? citation.file_id)
    ) || chat.files.find((f) => f.file_name === (citation.fileName || citation.file_name));
    if (file) setViewer({ file, citation });
  };
  const openSelectedDocument = () => {
    const file = chat.files.find((f) => chat.selectedFiles.includes(f.id));
    if (file) setViewer({ file, citation: null });
  };

  return (
    <div className={`fullscreen-chat${view === 'documents' ? ' documents-mode' : ''}`}>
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
        userDisplayName={userDisplayName}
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

      <div className={`chat-workspace ${viewer ? 'viewer-open' : ''}`}>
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
          <div className="chat-topbar-title" title={chatTitle}>
            <span aria-hidden="true">▤</span> {view === 'home' ? chatTitle : view[0].toUpperCase() + view.slice(1)}
          </div>
          <span className="chat-topbar-spacer" />
          {view === 'home' && chat.selectedFiles.length > 0 && !viewer && (
            <button type="button" className="viewer-open-btn" onClick={openSelectedDocument}>
              View document
            </button>
          )}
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
          <div className="documents-workspace">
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
            <NewChatPanel
              hasDocuments={chat.files.length > 0}
              loading={chat.loading}
              onOpenChat={() => setView('home')}
              onSendPrompt={(prompt) => { setView('home'); chat.sendMessage(prompt); }}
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
              userDisplayName={userDisplayName}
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
        />
          </>
        )}
      </div>
      {viewer && (
        <DocumentViewer
          key={`${viewer.file.id}-${viewer.citation?.pageNumber ?? viewer.citation?.page_number ?? 0}`}
          file={viewer.file}
          citation={viewer.citation}
          onClose={() => setViewer(null)}
        />
      )}
      </div>
    </div>
  );
}

export default ChatInterface;
