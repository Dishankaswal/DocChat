import { forwardRef, useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type ReactElement } from 'react';
import type { DocumentFile } from '../../types/domain';
import { Chip } from '../ui';
import { ACCEPTED_FILE_TYPES } from '../../utils/fileValidation';
import { documentKind, documentStatus, type DocumentStatusValue } from './DocumentsPage';

const MAX_TEXTAREA_HEIGHT = 160;
const MIN_TEXTAREA_HEIGHT = 42;
const MAX_VISIBLE_CHIPS = 3;

const iconProps = {
  viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.75,
  strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
} as const;
const ICONS = {
  plus: <svg {...iconProps}><path d="M12 5v14M5 12h14" /></svg>,
  files: <svg {...iconProps} data-icon="file-text"><path d="M15 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M15 3v5h5M9 13h6M9 17h6" /></svg>,
  chevron: <svg {...iconProps}><path d="m6 9 6 6 6-6" /></svg>,
  search: <svg {...iconProps}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>,
  x: <svg {...iconProps}><path d="M6 6l12 12M18 6 6 18" /></svg>,
  image: <svg {...iconProps}><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="8.5" cy="10" r="1.5" /><path d="m5 17 5-5 3 3 2-2 4 4" /></svg>,
  sheet: <svg {...iconProps}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M8 13h8M8 17h8M12 13v8" /></svg>,
  code: <svg {...iconProps}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="m10 13-2 2 2 2m4-4 2 2-2 2" /></svg>,
  check: <svg {...iconProps}><circle cx="12" cy="12" r="9" /><path d="m8.5 12.5 2.5 2.5 5-5" /></svg>,
  clock: <svg {...iconProps}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>,
  loader: <svg {...iconProps} className="spin"><path d="M12 3a9 9 0 1 0 9 9" /></svg>,
  alert: <svg {...iconProps}><circle cx="12" cy="12" r="9" /><path d="M12 8v5m0 3h.01" /></svg>,
  arrow: <svg {...iconProps} strokeWidth={2}><path d="M12 19V5m0 0-6 6m6-6 6 6" /></svg>,
};
const fileIcon = (file: DocumentFile) => {
  const kind = documentKind(file);
  return { kind, icon: kind === 'image' ? ICONS.image : kind === 'sheet' ? ICONS.sheet : kind === 'code' ? ICONS.code : ICONS.files };
};
const STATUS: Record<DocumentStatusValue, [ReactElement, string, string]> = {
  indexed: [ICONS.check, 'Indexed', 'Available for vector-based semantic retrieval.'],
  'not-indexed': [ICONS.clock, 'Not indexed', 'Available through local document search. Vector indexing is optional.'],
  processing: [ICONS.loader, 'Processing', 'Indexing is in progress.'],
  failed: [ICONS.alert, 'Failed', 'Processing failed. Open My Documents to retry.'],
};

// One authoritative document selection: the same selectedFiles state
// drives the chips, the count, this popover, My Documents and the
// documentIds sent to the retrieval backend. Knowledge was a second
// label over exactly this state, so it is consolidated here.
export interface ComposerProps {
  input: string;
  loading: boolean;
  failedQuestion?: string | null;
  onInput: (value: string) => void;
  onSend: () => void;
  onStop?: () => void;
  onRetry?: (question: string) => void;
  files?: DocumentFile[];
  selectedFiles?: string[];
  indexedIds?: string[];
  indexingId?: string | null;
  wouldExceedLimit?: (fileId: string) => boolean;
  uploadProgress?: string;
  filesLoading?: boolean;
  filesError?: string;
  onRetryLoad?: () => void;
  selectionPending?: boolean;
  pendingChipCount?: number;
  selectionUnavailable?: boolean;
  onRetrySelection?: () => void;
  onToggleFile?: (fileId: string) => void;
  onSelectFiles?: (ids: string[]) => void;
  onUploadFile?: (file: File) => void;
  pendingPrompt?: string;
  selectorOpenRequest?: number;
  onContinuePendingPrompt?: (prompt: string) => void;
  onCancelPendingPrompt?: () => void;
}

const Composer = forwardRef<HTMLTextAreaElement, ComposerProps>(function Composer(
  {
    input, loading, failedQuestion, onInput, onSend, onStop, onRetry,
    files = [], selectedFiles = [], indexedIds = [], indexingId = null,
    wouldExceedLimit = () => false, uploadProgress = '',
    filesLoading = false, filesError = '', onRetryLoad, selectionPending = false, pendingChipCount = 0, selectionUnavailable = false, onRetrySelection,
    onToggleFile, onSelectFiles, onUploadFile,
    pendingPrompt = '', selectorOpenRequest = 0, onContinuePendingPrompt, onCancelPendingPrompt,
  },
  textareaRef
) {
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  // Snapshot of the pending-prompt footer kept mounted for the whole
  // exit animation. The panel is bottom-anchored, so unmounting the
  // footer at dismissal start shrinks it and moves its top edge.
  const [closingFooter, setClosingFooter] = useState(false);
  const [query, setQuery] = useState('');
  const [panelMaxHeight, setPanelMaxHeight] = useState<number | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const selectAllRef = useRef<HTMLInputElement>(null);
  const closeTimerRef = useRef<number | undefined>(undefined);
  const openRef = useRef(false);
  const pendingRef = useRef('');
  // Prompt whose cancellation is deferred until the exit completes.
  const dismissedPromptRef = useRef('');
  const continueSubmittedRef = useRef(false);
  pendingRef.current = pendingPrompt;

  useLayoutEffect(() => {
    const textarea = typeof textareaRef === 'object' ? textareaRef?.current : null;
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(Math.max(textarea.scrollHeight, MIN_TEXTAREA_HEIGHT), MAX_TEXTAREA_HEIGHT)}px`;
    textarea.style.overflowY = textarea.scrollHeight > MAX_TEXTAREA_HEIGHT ? 'auto' : 'hidden';
  }, [input, textareaRef]);

  // Exit animation completes before unmount; reopening cancels it.
  // Reduced motion dismisses immediately. Selections are never
  // touched by dismissal. The pending-prompt footer stays mounted
  // until the exit finishes and the prompt is only cancelled then,
  // so panel dimensions and anchor never change mid-animation.
  const close = (refocus = false, { cancelPending = true }: { cancelPending?: boolean } = {}) => {
    if (refocus) triggerRef.current?.focus();
    if (!openRef.current) return;
    openRef.current = false;
    setOpen(false);
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (reduced) {
      if (cancelPending && pendingRef.current) {
        pendingRef.current = '';
        onCancelPendingPrompt?.();
      }
      setClosingFooter(false);
      setClosing(false);
      return;
    }
    if (pendingRef.current) setClosingFooter(true);
    if (cancelPending && pendingRef.current) {
      dismissedPromptRef.current = pendingRef.current;
    }
    setClosing(true);
    window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      setClosing(false);
      setClosingFooter(false);
      // Cancel only the prompt that was dismissed; a suggested
      // prompt chosen during the exit replaces it and survives.
      if (dismissedPromptRef.current && pendingRef.current === dismissedPromptRef.current) {
        pendingRef.current = '';
        onCancelPendingPrompt?.();
      }
      dismissedPromptRef.current = '';
    }, 180);
  };
  // The panel is positioned relative to the composer in CSS. It follows
  // every animated height/width change without measuring viewport offsets
  // or retaining a stale high-water mark. Only its available height needs
  // measuring to keep the search and list inside the viewport.
  const measurePanel = () => {
    const top = wrapRef.current?.getBoundingClientRect().top;
    if (top !== undefined && Number.isFinite(top)) setPanelMaxHeight(Math.max(100, Math.min(520, top - 26)));
  };
  const openPanel = () => {
    measurePanel();
    window.clearTimeout(closeTimerRef.current);
    // Reopening during the exit: a manual reopen completes the
    // dismissal cancellation (the footer leaves while the panel is
    // still at the start of its fade-in), while a new suggested
    // prompt has already replaced the dismissed one and is kept.
    if (dismissedPromptRef.current && pendingRef.current === dismissedPromptRef.current) {
      pendingRef.current = '';
      onCancelPendingPrompt?.();
    }
    dismissedPromptRef.current = '';
    setClosingFooter(false);
    setClosing(false);
    openRef.current = true;
    setOpen(true);
  };
  useEffect(() => {
    if (open) panelRef.current?.querySelector<HTMLInputElement>('input[type="search"]')?.focus({ preventScroll: true });
  }, [open]);
  const lastOpenRequestRef = useRef(0);
  useEffect(() => {
    if (selectorOpenRequest && selectorOpenRequest !== lastOpenRequestRef.current) {
      lastOpenRequestRef.current = selectorOpenRequest;
      continueSubmittedRef.current = false;
      openPanel();
    }
    // openPanel is stable enough for this request signal; including it
    // would reopen on unrelated renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectorOpenRequest]);
  useEffect(() => () => window.clearTimeout(closeTimerRef.current), []);

  useEffect(() => {
    if (!open) return undefined;
    // Any pointer down outside the panel dismisses it, including the
    // message input and the attach control; the trigger toggles via
    // its own click handler. Searching and selecting happen inside
    // the panel, so they never dismiss it.
    const onDoc = (e: globalThis.MouseEvent) => {
      const target = e.target instanceof Node ? e.target : null;
      if (panelRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      // Removing a document via its chip is part of selection, not
      // an outside click: the selector stays open.
      if (e.target instanceof Element && e.target.closest('.selected-doc-chips')) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(true); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const selectionBlocked = selectionPending || selectionUnavailable;
  const pendingChips = selectionPending ? Math.min(MAX_VISIBLE_CHIPS, pendingChipCount) : 0;
  const selected = files.filter((f) => selectedFiles.includes(f.id));
  const eligibleSelected = selected.filter((f) => !['failed', 'processing'].includes(f.ingestion_status));
  const continuePendingPrompt = () => {
    if (!pendingPrompt || !eligibleSelected.length || loading || continueSubmittedRef.current) return;
    continueSubmittedRef.current = true;
    const prompt = pendingPrompt;
    pendingRef.current = '';
    // Parent clears pendingPrompt on continue; snapshot the footer
    // first so the panel keeps its dimensions through the exit.
    setClosingFooter(true);
    close(false, { cancelPending: false });
    onContinuePendingPrompt?.(prompt);
  };
  useLayoutEffect(() => {
    if (open) measurePanel();
  }, [open, selected.length]);
  useEffect(() => {
    if (!open) return undefined;
    window.addEventListener('resize', measurePanel);
    const observer = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(measurePanel) : null;
    if (wrapRef.current) observer?.observe(wrapRef.current);
    return () => {
      window.removeEventListener('resize', measurePanel);
      observer?.disconnect();
    };
  }, [open]);
  const visible = files.filter((f) => f.file_name.toLowerCase().includes(query.trim().toLowerCase()));
  const visibleSelected = visible.filter((f) => selectedFiles.includes(f.id)).length;
  const allVisibleSelected = visible.length > 0 && visibleSelected === visible.length;
  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = visibleSelected > 0 && !allVisibleSelected;
  }, [visibleSelected, allVisibleSelected, open]);

  const toggleAllVisible = () => {
    if (!onSelectFiles) { visible.forEach((f) => { if (selectedFiles.includes(f.id) === allVisibleSelected) onToggleFile?.(f.id); }); return; }
    if (allVisibleSelected) onSelectFiles(selectedFiles.filter((id) => !visible.some((f) => f.id === id)));
    else onSelectFiles([...new Set([...selectedFiles, ...visible.map((f) => f.id)])]);
  };
  const handleFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) onUploadFile?.(file);
  };

  return (
    <>
      {failedQuestion && !loading && (
        <div className="chat-input-area composer-retry">
          <Chip className="sample-prompt-btn" onClick={() => onRetry?.(failedQuestion)}>
            Retry last question
          </Chip>
        </div>
      )}
      <div className="chat-input-area">
        <div className="input-wrapper" ref={wrapRef}>
          {/* Keep the strip mounted, but collapse its actual layout height
              when empty. The composer and selector move together. */}
          <div
            className={`selected-doc-chips${(!selectionBlocked && selected.length) || pendingChips ? ' has-selection' : ''}`}
            aria-label={selected.length ? 'Selected documents' : undefined}
            aria-hidden={selected.length ? undefined : true}
          >
            {Array.from({ length: pendingChips }, (_, index) => <span key={index} className="reload-placeholder reload-chip" />)}
            {!selectionBlocked && selected.length > 0 && (<>
              {selected.slice(0, MAX_VISIBLE_CHIPS).map((file) => {
                const { kind, icon } = fileIcon(file);
                return (
                  <span className="selected-doc-chip" key={file.id} title={file.file_name}>
                    <span className={`doc-file-icon ${kind}`} aria-hidden="true">{icon}</span>
                    <span className="selected-doc-chip-name">{file.file_name}</span>
                    <button type="button" aria-label={`Remove ${file.file_name} from selection`} onClick={() => onToggleFile?.(file.id)}>{ICONS.x}</button>
                  </span>
                );
              })}
              {selected.length > MAX_VISIBLE_CHIPS && (
                <button type="button" className="selected-doc-chip more" aria-label={`Show all ${selected.length} selected documents`} onClick={openPanel}>
                  +{selected.length - MAX_VISIBLE_CHIPS} more
                </button>
              )}
            </>)}
          </div>
          <textarea
            aria-label="Ask a question about your documents"
            aria-keyshortcuts="Meta+/ Control+/"
            ref={textareaRef}
            value={input}
            onFocus={() => { if (open) close(); }}
            onChange={(e) => { if (open) close(); onInput(e.target.value); }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (!selectionBlocked) onSend(); }
            }}
            placeholder="How can DocChat help you?"
            aria-disabled={loading || selectionBlocked}
            readOnly={selectionBlocked}
            rows={1}
          />
          <div className="composer-toolbar">
            <div className="composer-tools-left">
              <input
                type="file" id="composer-attach-input" accept={ACCEPTED_FILE_TYPES}
                style={{ display: 'none' }} disabled={selectionBlocked} onChange={handleFile}
              />
              <label htmlFor="composer-attach-input" className="composer-attach-btn" aria-label="Attach document" title="Attach document" onClick={() => { if (open) close(); }}>
                {ICONS.plus}<span className="sr-only">Attach</span>
              </label>
              <button
                type="button"
                ref={triggerRef}
                className="composer-tool-btn documents-btn"
                aria-haspopup="dialog"
                aria-expanded={open}
                aria-controls="composer-documents-panel"
                aria-label={selectionPending ? 'Loading selected documents' : selectionUnavailable ? (onRetrySelection ? 'Retry loading documents' : 'Documents unavailable') : `Documents, ${selected.length} of ${files.length} documents selected`}
                disabled={selectionBlocked && !onRetrySelection}
                onClick={() => selectionUnavailable ? onRetrySelection?.() : (open ? close() : openPanel())}
              >
                {ICONS.files} Documents
                <span className={`sources-count${selected.length ? ' active' : ''}`} aria-hidden="true">{selectionPending ? <span className="reload-placeholder reload-count" /> : selectionUnavailable ? 'Unavailable' : `${selected.length}/${files.length}`}</span>
                <span className="composer-chevron" aria-hidden="true">{ICONS.chevron}</span>
              </button>
            </div>
            {loading ? (
              <button type="button" aria-label="Stop generating" onClick={onStop} className="send-btn stop-btn">
                <span className="stop-icon" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button" aria-label="Send message" onClick={() => onSend()}
                disabled={selectionBlocked || !input.trim()} className="send-btn"
              >
                {ICONS.arrow}
              </button>
            )}
          </div>
          {(open || closing) && (
            <div id="composer-documents-panel" ref={panelRef} style={panelMaxHeight == null ? undefined : { maxHeight: panelMaxHeight }} aria-hidden={closing || undefined} className={`sources-popover document-selector${closing ? ' closing' : ''}`} role="dialog" aria-label="Select documents">
              <div className="sources-popover-head">
                <span className="sources-popover-heading"><strong>Select documents</strong><small>Choose documents for this conversation.</small></span>
                <button type="button" className="sources-popover-close" aria-label="Close document selector" title="Close" onClick={() => close(true)}>{ICONS.x}</button>
              </div>
              <div className="sources-search">
                <span aria-hidden="true">{ICONS.search}</span>
                <input
                  type="search" aria-label="Search documents" placeholder="Search documents..."
                  value={query} onChange={(e) => setQuery(e.target.value)}
                />
                {query && <button type="button" aria-label="Clear search" onClick={() => setQuery('')}>{ICONS.x}</button>}
              </div>
              {uploadProgress && <p className="upload-progress" role="status">{uploadProgress}</p>}
              {filesError ? (
                <div className="sources-empty" role="alert">
                  <p>{filesError}</p>
                  {onRetryLoad && <button type="button" onClick={onRetryLoad}>Retry</button>}
                </div>
              ) : filesLoading && files.length === 0 ? (
                <div className="sources-list" aria-label="Loading documents">
                  {[0, 1, 2].map((i) => <span key={i} className="sources-skeleton" aria-hidden="true" />)}
                </div>
              ) : files.length === 0 ? (
                <div className="sources-empty">
                  <p><strong>No documents yet.</strong></p>
                  <p>Upload a document to start asking questions.</p>
                  <label htmlFor="composer-attach-input" className="sources-upload">Upload a document</label>
                </div>
              ) : (
                <>
                  <div className="sources-select-all">
                    <label>
                      <input ref={selectAllRef} type="checkbox" aria-label="Select all visible documents" checked={allVisibleSelected} disabled={!visible.length} onChange={toggleAllVisible} />
                      Select all visible
                    </label>
                  </div>
                  <div className="sources-list">
                    {visible.length === 0 ? (
                      <div className="sources-empty">
                        <p><strong>No matching documents.</strong></p>
                        <p>Try a different search.</p>
                        <button type="button" onClick={() => setQuery('')}>Clear search</button>
                      </div>
                    ) : visible.map((file) => {
                      const isSelected = selectedFiles.includes(file.id);
                      const status = documentStatus(file, indexedIds, indexingId);
                      const [statusIcon, statusLabel, statusTitle] = STATUS[status];
                      const tokenTitle = file.token_estimate != null && Number.isFinite(file.token_estimate)
                        ? `${file.file_name} · ${file.token_estimate.toLocaleString()} tokens`
                        : file.file_name;
                      return (
                        <label key={file.id} className={`sources-item${isSelected ? ' selected' : ''}`} title={tokenTitle}>
                          <input
                            type="checkbox"
                            aria-label={`Select document ${file.file_name}`}
                            checked={isSelected}
                            disabled={!isSelected && wouldExceedLimit(file.id)}
                            onChange={() => onToggleFile?.(file.id)}
                          />
                          <span className="sources-item-name" title={tokenTitle}>{file.file_name}{file.token_estimate != null && Number.isFinite(file.token_estimate) && <span className="sr-only">, {file.token_estimate.toLocaleString()} tokens</span>}</span>
                          <span className={`doc-status ${status}`} title={statusTitle}>{statusIcon}{statusLabel}</span>
                        </label>
                      );
                    })}
                  </div>
                  <div className="sources-footer">
                    <span>{selected.length} of {files.length} selected</span>
                    <button type="button" disabled={!selected.length} onClick={() => (onSelectFiles ? onSelectFiles([]) : selected.forEach((f) => onToggleFile?.(f.id)))}>Clear selection</button>
                  </div>
                </>
              )}
              {(pendingPrompt || closingFooter) && (
                <div className="sources-pending-prompt">
                  <span role="status">Select a document to continue.</span>
                  <button
                    type="button"
                    className="sources-continue-btn"
                    disabled={closing || !pendingPrompt || !eligibleSelected.length || loading}
                    onClick={continuePendingPrompt}
                  >
                    Continue
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
        <p className="composer-hint">DocChat can make mistakes. Please review critical information using the cited sources.</p>
      </div>
    </>
  );
});

export default Composer;
