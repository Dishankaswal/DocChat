import { forwardRef, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Chip } from '../ui';
import { ACCEPTED_FILE_TYPES } from '../../utils/fileValidation';

const MAX_TEXTAREA_HEIGHT = 160;

const Composer = forwardRef(function Composer(
  {
    input, loading, failedQuestion, onInput, onSend, onStop, onRetry,
    files = [], selectedFiles = [], wouldExceedLimit = () => false,
    uploadProgress = '', onToggleFile, onUploadFile, onOpenDocuments,
  },
  textareaRef
) {
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapRef = useRef(null);

  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(Math.max(textarea.scrollHeight, 56), MAX_TEXTAREA_HEIGHT)}px`;
    textarea.style.overflowY = textarea.scrollHeight > MAX_TEXTAREA_HEIGHT ? 'auto' : 'hidden';
  }, [input, textareaRef]);

  useEffect(() => {
    if (!sourcesOpen) return undefined;
    const onDoc = (e) => { if (!wrapRef.current?.contains(e.target)) setSourcesOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setSourcesOpen(false); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [sourcesOpen]);

  const visible = files.filter((f) => f.file_name.toLowerCase().includes(query.trim().toLowerCase()));
  const handleFile = (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) onUploadFile?.(file);
  };

  return (
    <>
      {failedQuestion && !loading && (
        <div className="chat-input-area composer-retry">
          <Chip className="sample-prompt-btn" onClick={() => onRetry(failedQuestion)}>
            Retry last question
          </Chip>
        </div>
      )}
      <div className="chat-input-area">
        <div className="input-wrapper" ref={wrapRef}>
          <textarea
            aria-label="Ask a question about your documents"
            ref={textareaRef}
            value={input}
            onChange={(e) => onInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onSend(); }
            }}
            placeholder="How can DocChat help you?"
            disabled={loading}
            rows={2}
          />
          <div className="composer-toolbar">
            <div className="composer-tools-left">
              <button
                type="button"
                className="composer-tool-btn sources-btn"
                aria-haspopup="dialog"
                aria-expanded={sourcesOpen}
                onClick={() => setSourcesOpen(!sourcesOpen)}
              >
                <span aria-hidden="true">▤</span> Knowledge
                {selectedFiles.length > 0 && <span className="sources-count">{selectedFiles.length}</span>}
                <span aria-hidden="true">▾</span>
              </button>
              <input
                type="file" id="composer-attach-input" accept={ACCEPTED_FILE_TYPES}
                style={{ display: 'none' }} onChange={handleFile}
              />
              <label htmlFor="composer-attach-input" className="composer-tool-btn attach-btn">
                <span aria-hidden="true">＋</span> Attach
              </label>
            </div>
            {loading ? (
              <button type="button" aria-label="Stop generating" onClick={onStop} className="send-btn stop-btn">
                <span className="stop-icon" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button" aria-label="Send message" onClick={() => onSend()}
                disabled={!input.trim()} className="send-btn"
              >
                ↑
              </button>
            )}
          </div>
          {sourcesOpen && (
            <div className="sources-popover" role="dialog" aria-label="Choose knowledge sources">
              <div className="sources-popover-head">
                <strong>Knowledge</strong>
                <button type="button" onClick={() => { setSourcesOpen(false); onOpenDocuments?.(); }}>
                  Manage documents
                </button>
              </div>
              <div className="sources-search">
                <span aria-hidden="true">⌕</span>
                <input
                  type="search" aria-label="Search documents" placeholder="Search documents"
                  value={query} onChange={(e) => setQuery(e.target.value)} autoFocus
                />
              </div>
              {uploadProgress && <p className="upload-progress" role="status">{uploadProgress}</p>}
              <div className="sources-list">
                {files.length === 0 ? (
                  <p className="sources-empty">No documents yet. Attach one to get started.</p>
                ) : visible.length === 0 ? (
                  <p className="sources-empty">No documents match your search.</p>
                ) : visible.map((file) => {
                  const isSelected = selectedFiles.includes(file.id);
                  return (
                    <label key={file.id} className={`sources-item${isSelected ? ' selected' : ''}`}>
                      <input
                        type="checkbox"
                        aria-label={`Select document ${file.file_name}`}
                        checked={isSelected}
                        disabled={!isSelected && wouldExceedLimit(file.id)}
                        onChange={() => onToggleFile?.(file.id)}
                      />
                      <span aria-hidden="true">▤</span>
                      <span className="sources-item-name">{file.file_name}</span>
                      {file.page_count ? <small>{file.page_count} pages</small> : null}
                    </label>
                  );
                })}
              </div>
              <label htmlFor="composer-attach-input" className="sources-upload">
                <span aria-hidden="true">⇪</span> Upload a document
              </label>
            </div>
          )}
        </div>
        <p className="composer-hint">DocChat can make mistakes. Please review critical information using the cited sources.</p>
      </div>
    </>
  );
});

export default Composer;
