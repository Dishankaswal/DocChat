import { forwardRef, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Chip } from '../ui';
import { ACCEPTED_FILE_TYPES } from '../../utils/fileValidation';

const MAX_TEXTAREA_HEIGHT = 160;
const MIN_TEXTAREA_HEIGHT = 44;

const Composer = forwardRef(function Composer(
  {
    input, loading, failedQuestion, onInput, onSend, onStop, onRetry,
    files = [], selectedFiles = [], wouldExceedLimit = () => false,
    uploadProgress = '', onToggleFile, onUploadFile, onOpenDocuments, knowledgeOpenSignal = 0,
  },
  textareaRef
) {
  const [openPanel, setOpenPanel] = useState(null);
  const sourcesOpen = openPanel === 'knowledge';
  const documentsOpen = openPanel === 'documents';
  const [query, setQuery] = useState('');
  const wrapRef = useRef(null);

  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(Math.max(textarea.scrollHeight, MIN_TEXTAREA_HEIGHT), MAX_TEXTAREA_HEIGHT)}px`;
    textarea.style.overflowY = textarea.scrollHeight > MAX_TEXTAREA_HEIGHT ? 'auto' : 'hidden';
  }, [input, textareaRef]);

  useEffect(() => {
    if (knowledgeOpenSignal > 0) setOpenPanel('knowledge');
  }, [knowledgeOpenSignal]);

  useEffect(() => {
    if (!openPanel) return undefined;
    const onDoc = (e) => { if (!wrapRef.current?.contains(e.target)) setOpenPanel(null); };
    const onKey = (e) => { if (e.key === 'Escape') setOpenPanel(null); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [openPanel]);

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
            aria-disabled={loading}
            rows={1}
          />
          <div className="composer-toolbar">
            <div className="composer-tools-left">
              <input
                type="file" id="composer-attach-input" accept={ACCEPTED_FILE_TYPES}
                style={{ display: 'none' }} onChange={handleFile}
              />
              <label htmlFor="composer-attach-input" className="composer-attach-btn" aria-label="Attach document" title="Attach document">
                <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg><span className="sr-only">Attach</span>
              </label>
              <button
                type="button"
                className="composer-tool-btn sources-btn"
                aria-haspopup="dialog"
                aria-expanded={sourcesOpen}
                aria-controls="composer-knowledge-panel"
                onClick={() => setOpenPanel(sourcesOpen ? null : 'knowledge')}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h5v16H5zM12 4h5v16h-5zM19 5l3 1-4 15-3-1z" /></svg> Knowledge
                {selectedFiles.length > 0 && <span className="sources-count">{selectedFiles.length}</span>}
                <span aria-hidden="true">⌄</span>
              </button>
              <button
                type="button"
                className="composer-tool-btn documents-btn"
                aria-haspopup="dialog"
                aria-expanded={documentsOpen}
                aria-controls="composer-documents-panel"
                aria-label="Select existing documents"
                onClick={() => setOpenPanel(documentsOpen ? null : 'documents')}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3h8l4 4v14H8zM16 3v5h5M5 7v14h11" /></svg> Documents
                <span className="sources-count" aria-label={`${files.length} documents`}>{files.length}</span>
              </button>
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
                <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5m0 0-6 6m6-6 6 6" /></svg>
              </button>
            )}
          </div>
          {sourcesOpen && (
            <div id="composer-knowledge-panel" className="sources-popover" role="dialog" aria-label="Choose knowledge sources">
              <div className="sources-popover-head">
                <strong>Knowledge</strong>
                <button type="button" onClick={() => { setOpenPanel(null); onOpenDocuments?.(); }}>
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
          {documentsOpen && (
            <div id="composer-documents-panel" className="sources-popover documents-popover" role="dialog" aria-label="Choose existing documents">
              <div className="sources-popover-head">
                <strong>Documents</strong>
                <button type="button" onClick={() => { setOpenPanel(null); onOpenDocuments?.(); }}>Manage documents</button>
              </div>
              <div className="sources-search">
                <span aria-hidden="true">⌕</span>
                <input type="search" aria-label="Search existing documents" placeholder="Search documents" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
              </div>
              <div className="sources-list">
                {files.length === 0 ? <p className="sources-empty">No documents yet. Use + to attach one.</p> : visible.length === 0 ? <p className="sources-empty">No documents match your search.</p> : visible.map((file) => {
                  const isSelected = selectedFiles.includes(file.id);
                  return (
                    <label key={file.id} className={`sources-item${isSelected ? ' selected' : ''}`}>
                      <input type="checkbox" aria-label={`Select existing document ${file.file_name}`} checked={isSelected} disabled={!isSelected && wouldExceedLimit(file.id)} onChange={() => onToggleFile?.(file.id)} />
                      <span aria-hidden="true">▤</span>
                      <span className="sources-item-name">{file.file_name}</span>
                      {file.page_count ? <small>{file.page_count} pages</small> : null}
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </div>
        <p className="composer-hint">DocChat can make mistakes. Please review critical information using the cited sources.</p>
      </div>
    </>
  );
});

export default Composer;
