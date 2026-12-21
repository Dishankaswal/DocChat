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


export function FilesColumn({
  files, selectedFiles, selectedTokens, indexedIds, indexingId, uploadProgress,
  wouldExceedLimit, onToggleFile, onIndexFile, onDeleteFile, onUploadFile, onRetryFile, onOpenFile,
}) {
  const [query, setQuery] = useState('');
  const [dragging, setDragging] = useState(false);
  const visible = files.filter((f) => f.file_name.toLowerCase().includes(query.trim().toLowerCase()));
  const totalBytes = files.reduce((sum, f) => sum + (f.file_size || 0), 0);
  const storageLabel = totalBytes >= 1024 * 1024
    ? `${(totalBytes / (1024 * 1024)).toFixed(1)} MB`
    : `${(totalBytes / 1024).toFixed(1)} KB`;
  return (
    <aside
      className={`files-column${dragging ? ' dragging' : ''}`}
      aria-labelledby="files-heading"
      onDragEnter={(e) => { e.preventDefault(); setDragging(true); }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => { e.preventDefault(); setDragging(false); const f = e.dataTransfer?.files?.[0]; if (f) onUploadFile(f); }}
    >
      <div className="files-column-header">
        <h2 id="files-heading">Files</h2>
        <input
          type="file" id="files-upload-input" accept={ACCEPTED_FILE_TYPES} style={{ display: 'none' }}
          onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) onUploadFile(f); }}
        />
        <label htmlFor="files-upload-input" className="files-upload-pill">
          <UploadIcon /> Upload
        </label>
      </div>
      <div className="files-search">
        <span aria-hidden="true">⌕</span>
        <input
          type="search" aria-label="Search files" placeholder="Search files"
          value={query} onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {uploadProgress && <p className="upload-progress files-progress" role="status" aria-live="polite">{uploadProgress}</p>}
      <div className="files-list">
        {files.length === 0 ? (
          <div className="files-empty">
            <span className="files-empty-icon" aria-hidden="true">▤</span>
            <p>No files yet</p>
            <small>Upload a PDF, image or text file to start chatting with it.</small>
            <label htmlFor="files-upload-input" className="files-upload-pill large"><UploadIcon /> Upload a file</label>
          </div>
        ) : visible.length === 0 ? (
          <p className="files-no-results">No files match “{query}”.</p>
        ) : visible.map((file) => {
          const isSelected = selectedFiles.includes(file.id);
          const canSelect = isSelected || !wouldExceedLimit(file.id);
          return (
            <div key={file.id} className={`files-item${isSelected ? ' selected' : ''}`}>
              <input
                type="checkbox" aria-label={`Select document ${file.file_name}`}
                checked={isSelected} disabled={!canSelect} onChange={() => onToggleFile(file.id)}
              />
              <button type="button" className="files-item-main" onClick={() => onOpenFile?.(file)} title="Open in viewer">
                <span className="document-file-icon" aria-hidden="true">▤</span>
                <span className="files-item-text">
                  <strong>{file.file_name}</strong>
                  <small>
                    {(file.file_size / 1024).toFixed(1)} KB · {fileTokenEstimate(file).toLocaleString()} tokens
                    {file.page_count ? ` · ${file.page_count} pages` : ''}
                    {indexedIds.includes(file.id) ? ' · indexed' : ''}
                    {file.ingestion_status && file.ingestion_status !== 'ready' ? ` · ${file.ingestion_status}` : ''}
                    {file.index_truncated ? ' · truncated' : ''}
                  </small>
                </span>
              </button>
              <button type="button" className="files-item-action" aria-label={`Index ${file.file_name} for semantic search`}
                title={indexedIds.includes(file.id) ? 'Indexed for semantic search' : 'Index for semantic search'}
                disabled={indexingId === file.id} onClick={() => onIndexFile(file.id)}>
                {indexingId === file.id ? '…' : indexedIds.includes(file.id) ? '✓' : '⌕'}
              </button>
              {file.ingestion_status === 'failed' && file.storage_path && (
                <button type="button" className="files-item-action" aria-label={`Retry processing ${file.file_name}`} onClick={() => onRetryFile(file)}>↻</button>
              )}
              <button type="button" className="files-item-action" aria-label={`Delete document ${file.file_name}`}
                onClick={() => { if (confirm('Delete this file?')) onDeleteFile(file.id); }}>×</button>
            </div>
          );
        })}
      </div>
      <div className="files-storage">
        <div className="files-storage-row">
          <span>Storage used</span><span>{storageLabel} · {files.length} {files.length === 1 ? 'file' : 'files'}</span>
        </div>
        <div className="files-storage-bar" aria-hidden="true">
          <span style={{ width: `${Math.min((totalBytes / (1024 * 1024 * 1024)) * 100, 100)}%` }} />
        </div>
        <small>{selectedTokens.toLocaleString()} tokens selected for this chat</small>
      </div>
    </aside>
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
