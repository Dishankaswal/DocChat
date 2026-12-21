import { ACCEPTED_FILE_TYPES } from '../../utils/fileValidation';
import { fileTokenEstimate } from '../../data/docchatRepository';
import { authRepository } from '../../data/authRepository';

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
  return (
    <section className="app-panel" aria-labelledby="documents-heading">
      <div className="app-panel-header">
        <div>
          <p className="app-panel-eyebrow">Library</p>
          <h1 id="documents-heading">Documents</h1>
          <p>Upload files, choose what to chat with, and check indexing.</p>
        </div>
        <div>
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
          <label htmlFor="documents-upload-input" className="app-primary-btn">
            Upload file
          </label>
          {uploadProgress && (
            <p className="upload-progress" role="status" aria-live="polite">
              {uploadProgress}
            </p>
          )}
        </div>
      </div>

      {files.length === 0 ? (
        <div className="app-empty-card">
          <h2>No documents yet</h2>
          <p>Upload a PDF, image or text file to start asking questions.</p>
        </div>
      ) : (
        <ul className="document-card-list">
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
      )}

      <button type="button" className="app-primary-btn" onClick={onOpenChat}>
        Chat with selected documents
      </button>
    </section>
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
