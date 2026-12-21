// Rendering shell for the signed-in chat. State and side effects
// live in useDocChat; Supabase queries live in the data layer.
import { useCallback, useEffect, useRef, useState } from 'react';
import { GEMINI_TOKEN_LIMIT, useDocChat } from '../hooks/useDocChat';
import Sidebar from './chat/Sidebar';
import MessageList from './chat/MessageList';
import Composer from './chat/Composer';
import DocumentViewer from './chat/DocumentViewer';
import { DocumentsPanel, HelpPanel, SettingsPanel } from './chat/AppPanels';
import { appViewPath, chatPath } from '../utils/navigation';

function ChatInterface({ userId, onLogout, userDisplayName, onReady, route, onNavigate }) {
  const chat = useDocChat(userId);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const view = route?.view || 'home';
  const routeChatId = route?.chatId || null;
  const viewerDocId = route?.params?.get('document') || null;
  const viewerPage = route?.params?.get('page') || null;
  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);

  // Keyboard shortcuts: Cmd/Ctrl+K new chat, Cmd/Ctrl+/ focus input.
  const { newChat } = chat;
  const goNewChat = useCallback(() => { newChat(); onNavigate?.('/app'); }, [newChat, onNavigate]);
  useEffect(() => {
    const onKey = (e) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      if (e.key.toLowerCase() === 'k') {
        e.preventDefault();
        goNewChat();
      } else if (e.key === '/') {
        e.preventDefault();
        textareaRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goNewChat]);

  useEffect(() => {
    if (!chat.initialLoading) onReady?.();
  }, [chat.initialLoading, onReady]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chat.messages]);

  // URL is the source of truth: loading a chat, going back to a
  // previous chat, or opening /app directly all flow through here.
  const { loadChat, currentChatId } = chat;
  const loadedRouteRef = useRef(undefined);
  useEffect(() => {
    if (view !== 'home') return;
    if (routeChatId && routeChatId !== currentChatId && loadedRouteRef.current !== routeChatId) {
      loadedRouteRef.current = routeChatId;
      loadChat(routeChatId);
    } else if (!routeChatId && currentChatId && loadedRouteRef.current !== null) {
      loadedRouteRef.current = null;
      newChat();
    }
  }, [view, routeChatId, currentChatId, loadChat, newChat]);

  // A freshly saved chat gets its id in the URL (replace, same page).
  useEffect(() => {
    if (view === 'home' && currentChatId && !routeChatId) {
      loadedRouteRef.current = currentChatId;
      onNavigate?.(chatPath(currentChatId), { replace: true });
    }
  }, [view, currentChatId, routeChatId, onNavigate]);

  const goView = (next) => onNavigate?.(appViewPath(next, chat.currentChatId));
  const viewerFile = viewerDocId ? chat.files.find((f) => f.id === viewerDocId) : null;
  const [openedCitation, setOpenedCitation] = useState(null);
  const viewer = viewerFile
    ? {
        file: viewerFile,
        citation:
          openedCitation?.documentId === viewerDocId
            ? openedCitation
            : viewerPage
              ? { documentId: viewerDocId, pageNumber: Number(viewerPage) }
              : null,
      }
    : null;
  const openViewer = (file, citation) => {
    setOpenedCitation(citation ? { ...citation, documentId: file.id } : null);
    const page = citation?.pageNumber ?? citation?.page_number;
    const base = view === 'home' ? chatPath(chat.currentChatId) : appViewPath(view, chat.currentChatId);
    onNavigate?.(`${base}?document=${encodeURIComponent(file.id)}${page ? `&page=${page}` : ''}`);
  };
  const closeViewer = () => {
    const base = view === 'home' ? chatPath(chat.currentChatId) : appViewPath(view, chat.currentChatId);
    onNavigate?.(base);
  };

  const currentChat = chat.chats.find((c) => c.id === chat.currentChatId);
  const chatTitle = currentChat?.title || (chat.messages.length ? 'Current chat' : 'New chat');
  const openCitation = (citation) => {
    const file = chat.files.find(
      (f) => f.id === (citation.documentId ?? citation.fileId ?? citation.file_id)
    ) || chat.files.find((f) => f.file_name === (citation.fileName || citation.file_name));
    if (file) openViewer(file, citation);
  };
  const openSelectedDocument = () => {
    const file = chat.files.find((f) => chat.selectedFiles.includes(f.id));
    if (file) openViewer(file, null);
  };

  return (
    <div className={`fullscreen-chat docsgpt-layout anything-layout${view === 'documents' ? ' documents-mode' : ''}`}>
      <Sidebar
        open={sidebarOpen}
        chats={chat.chats}
        currentChatId={chat.currentChatId}
        selectedTokens={chat.selectedTokens}
        userDisplayName={userDisplayName}
        view={view}
        onNavigate={(next) => { goView(next); if (window.innerWidth <= 768) setSidebarOpen(false); }}
        onNewChat={goNewChat}
        onLoadChat={(id) => onNavigate?.(chatPath(id))}
        onDeleteChat={async (id) => { await chat.deleteChat(id); if (routeChatId === id) onNavigate?.('/app', { replace: true }); }}
        onCollapse={() => setSidebarOpen(false)}
      />

      <div className={`chat-workspace ${viewer ? 'viewer-open' : ''}`}>
      <div className="chat-main-area">
        <div className="chat-topbar">
          {!sidebarOpen && (<button
            type="button"
            className="sidebar-toggle"
            aria-label={sidebarOpen ? 'Close sidebar' : 'Open sidebar'}
            aria-expanded={sidebarOpen}
            onClick={() => setSidebarOpen(!sidebarOpen)}
          >
            ☰
          </button>)}
          <div className="chat-topbar-title" title={chatTitle}>
            <span aria-hidden="true">▤</span> {view === 'home' ? chatTitle : view[0].toUpperCase() + view.slice(1)}
          </div>
          <span className="chat-topbar-spacer" />
          {view === 'home' && chat.selectedFiles.length > 0 && !viewer && (
            <button type="button" className="viewer-open-btn" onClick={openSelectedDocument}>
              View document
            </button>
          )}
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
          <button type="button" className="topbar-avatar" aria-label="Open settings" title={userDisplayName} onClick={() => goView('settings')}>
            {(userDisplayName || 'DocChat').split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}
          </button>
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
              onOpenChat={() => goView('home')}
            />
          </div>
        ) : view === 'help' ? (
          <div className="chat-messages-area app-panel-scroll">
            <HelpPanel
              onOpenChat={() => goView('home')}
              onOpenDocuments={() => goView('documents')}
            />
          </div>
        ) : view === 'settings' ? (
          <div className="chat-messages-area app-panel-scroll">
            <SettingsPanel
              userDisplayName={userDisplayName}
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
          files={chat.files}
          selectedFiles={chat.selectedFiles}
          wouldExceedLimit={chat.wouldExceedLimit}
          uploadProgress={chat.uploadProgress}
          onToggleFile={chat.toggleFileSelection}
          onUploadFile={chat.uploadFile}
          onOpenDocuments={() => goView('documents')}
        />
          </>
        )}
      </div>
      {viewer && (
        <DocumentViewer
          key={`${viewer.file.id}-${viewer.citation?.pageNumber ?? viewer.citation?.page_number ?? 0}`}
          file={viewer.file}
          citation={viewer.citation}
          onClose={closeViewer}
        />
      )}
      </div>
    </div>
  );
}

export default ChatInterface;
