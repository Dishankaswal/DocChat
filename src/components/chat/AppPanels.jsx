import { useRef, useState } from 'react';
import { ACCEPTED_FILE_TYPES } from '../../utils/fileValidation';
import { fileTokenEstimate } from '../../data/docchatRepository';
import { authRepository } from '../../data/authRepository';

const UploadIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V5m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

function DocumentIllustration() {
  return (
    <div className="documents-illustration" aria-hidden="true">
      <span className="documents-sheet sheet-back" />
      <span className="documents-sheet sheet-mid" />
      <span className="documents-sheet sheet-front">
        <i /><i /><i />
      </span>
      <span className="documents-pdf-badge">PDF</span>
    </div>
  );
}


export function DocumentsPanel({
  files,
  selectedFiles,
  indexedIds,
  indexingId,
  uploadProgress,
  wouldExceedLimit,
  onToggleFile,
  onIndexFile,
  onDeleteFile,
  onUploadFile,
  onRetryFile,
  onOpenChat,
}) {
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);

  const handleDrop = (e) => {
    e.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) onUploadFile(file);
  };
  const dragProps = {
    onDragEnter: (e) => { e.preventDefault(); dragDepth.current += 1; setDragging(true); },
    onDragOver: (e) => e.preventDefault(),
    onDragLeave: () => { dragDepth.current -= 1; if (dragDepth.current <= 0) setDragging(false); },
    onDrop: handleDrop,
  };
  const uploadInput = (
    <input
      type="file"
      id="documents-upload-input"
      accept={ACCEPTED_FILE_TYPES}
      style={{ display: 'none' }}
      onChange={(e) => {
        const file = e.target.files[0];
        e.target.value = '';
        if (file) onUploadFile(file);
      }}
    />
  );

  return (
    <section
      className={`documents-card${dragging ? ' dragging' : ''}`}
      aria-labelledby="documents-heading"
      {...dragProps}
    >
      <div className="documents-card-header">
        <h1 id="documents-heading">Documents</h1>
        {uploadInput}
        <label htmlFor="documents-upload-input" className="documents-upload-icon" aria-label="Upload a file" title="Upload a file">
          <UploadIcon />
        </label>
      </div>
      {uploadProgress && (
        <p className="upload-progress documents-progress" role="status" aria-live="polite">
          {uploadProgress}
        </p>
      )}

      {files.length === 0 ? (
        <div className="documents-empty">
          <DocumentIllustration />
          <h2>Add your first document</h2>
          <p>Upload a PDF, image or text file to start asking questions.</p>
          <label htmlFor="documents-upload-input" className="documents-upload-btn">
            <UploadIcon /> Upload a file
          </label>
          <div className="documents-dropzone" aria-label="Drag and drop a file here to upload">
            <UploadIcon /> Or drag and drop a file here
          </div>
        </div>
      ) : (
        <>
          <ul className="document-card-list documents-list">
            {files.map((file) => {
              const isSelected = selectedFiles.includes(file.id);
              const canSelect = isSelected || !wouldExceedLimit(file.id);
              return (
                <li key={file.id} className={`document-card${isSelected ? ' selected' : ''}`}>
                  <label className="document-card-main">
                    <input
                      type="checkbox"
                      aria-label={`Select document ${file.file_name}`}
                      checked={isSelected}
                      disabled={!canSelect}
                      onChange={() => onToggleFile(file.id)}
                    />
                    <span className="document-file-icon" aria-hidden="true">▤</span>
                    <span>
                      <strong>{file.file_name}</strong>
                      <small>
                        {(file.file_size / 1024).toFixed(1)} KB ·{' '}
                        {fileTokenEstimate(file).toLocaleString()} tokens
                        {file.page_count ? ` · ${file.page_count} pages` : ''}
                        {indexedIds.includes(file.id) ? ' · indexed' : ''}
                        {file.ingestion_status && file.ingestion_status !== 'ready'
                          ? ` · ${file.ingestion_status}`
                          : ''}
                      </small>
                    </span>
                  </label>
                  <div className="document-card-actions">
                    <button
                      type="button"
                      onClick={() => onIndexFile(file.id)}
                      disabled={indexingId === file.id}
                    >
                      {indexingId === file.id
                        ? 'Indexing'
                        : indexedIds.includes(file.id)
                          ? 'Indexed'
                          : 'Index'}
                    </button>
                    {file.ingestion_status === 'failed' && file.storage_path && (
                      <button type="button" onClick={() => onRetryFile(file)}>
                        Retry
                      </button>
                    )}
                    <button
                      type="button"
                      className="danger-link"
                      onClick={() => {
                        if (confirm('Delete this file?')) onDeleteFile(file.id);
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="documents-dropzone compact" aria-label="Drag and drop a file here to upload">
            <UploadIcon /> Or drag and drop a file here
          </div>
          <div className="documents-card-footer">
            <label htmlFor="documents-upload-input" className="documents-upload-btn">
              <UploadIcon /> Upload a file
            </label>
            <button type="button" className="documents-chat-btn" onClick={onOpenChat}>
              Chat with selected documents
            </button>
          </div>
        </>
      )}
    </section>
  );
}

export function NewChatPanel({ hasDocuments, loading, onSendPrompt, onOpenChat }) {
  const [question, setQuestion] = useState('');
  const prompts = [
    'What is this document about?',
    'Summarise the key points.',
  ];
  const submit = (e) => {
    e.preventDefault();
    const text = question.trim();
    if (!text) { onOpenChat(); return; }
    setQuestion('');
    onSendPrompt(text);
  };
  return (
    <aside className="documents-chat-panel" aria-labelledby="documents-chat-heading">
      <h2 id="documents-chat-heading">New chat</h2>
      <div className="documents-chat-empty">
        <span className="documents-chat-icon" aria-hidden="true">▤</span>
        <h3>Ready when you are.</h3>
        <p>{hasDocuments ? 'Select a document, then ask a question.' : 'Add a document to start a conversation.'}</p>
        <div className="documents-chat-prompts">
          {prompts.map((prompt) => (
            <button key={prompt} type="button" disabled={loading} onClick={() => onSendPrompt(prompt)}>
              <span aria-hidden="true">◯</span> {prompt}
            </button>
          ))}
        </div>
      </div>
      <form className="documents-chat-composer" onSubmit={submit}>
        <input
          aria-label="Ask about your documents"
          placeholder="Ask about your documents..."
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <button type="submit" aria-label="Send question" disabled={loading}>➤</button>
      </form>
    </aside>
  );
}

export function HelpPanel({ onOpenChat, onOpenDocuments }) {
  return (
    <section className="app-panel" aria-labelledby="help-heading">
      <div className="app-panel-header">
        <div>
          <p className="app-panel-eyebrow">Guide</p>
          <h1 id="help-heading">Help</h1>
          <p>Simple steps for getting useful, checkable answers.</p>
        </div>
      </div>
      <div className="help-grid">
        <article className="app-card">
          <h2>1. Add a document</h2>
          <p>Upload a PDF, image or text file from Documents.</p>
          <button type="button" onClick={onOpenDocuments}>Open Documents</button>
        </article>
        <article className="app-card">
          <h2>2. Select and ask</h2>
          <p>Tick the documents for this chat, then ask in plain English.</p>
          <button type="button" onClick={onOpenChat}>Open chat</button>
        </article>
        <article className="app-card">
          <h2>3. Check the source</h2>
          <p>Open a citation under an answer to see the page and section used.</p>
        </article>
        <article className="app-card">
          <h2>Keyboard shortcuts</h2>
          <p>Ctrl or Cmd + K starts a new chat. Ctrl or Cmd + / focuses the question box.</p>
        </article>
      </div>
    </section>
  );
}

export function SettingsPanel({ userDisplayName, theme, onToggleTheme, onLogout }) {
  const deleteAccount = async () => {
    const typed = prompt(
      'Delete your account and all documents and chats permanently? Type DELETE to confirm.'
    );
    if (typed !== 'DELETE') return;
    const password = prompt('Re-enter your password to confirm account deletion.');
    if (!password) return;
    try {
      await authRepository.deleteAccount(password);
      alert('Your account has been deleted.');
      onLogout();
    } catch (error) {
      alert(error.message);
    }
  };

  return (
    <section className="app-panel" aria-labelledby="settings-heading">
      <div className="app-panel-header">
        <div>
          <p className="app-panel-eyebrow">Account</p>
          <h1 id="settings-heading">Settings</h1>
          <p>Manage your appearance and account.</p>
        </div>
      </div>
      <div className="settings-list">
        <article className="app-card settings-row">
          <div>
            <h2>Signed in as</h2>
            <p>{userDisplayName}</p>
          </div>
          <button type="button" onClick={onLogout}>Logout</button>
        </article>
        <article className="app-card settings-row">
          <div>
            <h2>Appearance</h2>
            <p>Currently using the {theme} theme.</p>
          </div>
          <button type="button" onClick={onToggleTheme}>
            Switch to {theme === 'dark' ? 'light' : 'dark'}
          </button>
        </article>
        <article className="app-card settings-row danger-card">
          <div>
            <h2>Delete account</h2>
            <p>Permanently remove your account, documents and chats.</p>
          </div>
          <button type="button" className="danger-btn" onClick={deleteAccount}>
            Delete account
          </button>
        </article>
      </div>
    </section>
  );
}
