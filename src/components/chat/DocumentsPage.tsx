import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import type { DocumentFile } from '../../types/domain';
import { createPortal } from 'react-dom';
import { ACCEPTED_FILE_TYPES, formatBytes } from '../../utils/fileValidation';

const paths = {
  upload: <><path d="M12 16V4m0 0 4 4m-4-4L8 8" /><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></>,
  cloud: <><path d="M7 18a4 4 0 1 1 .6-7.96A5.5 5.5 0 0 1 18.3 12 3.5 3.5 0 0 1 17.5 19H7z" /><path d="M12 12v8m0-8-3 3m3-3 3 3" /></>,
  files: <><path d="M15 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M15 3v5h5M9 13h6M9 17h6" /></>,
  check: <><circle cx="12" cy="12" r="9" /><path d="m8.5 12.5 2.5 2.5 5-5" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  image: <><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="8.5" cy="10" r="1.5" /><path d="m5 17 5-5 3 3 2-2 4 4" /></>,
  sheet: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M8 13h8M8 17h8M12 13v8" /></>,
  code: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="m10 13-2 2 2 2m4-4 2 2-2 2" /></>,
  alert: <><circle cx="12" cy="12" r="9" /><path d="M12 8v5m0 3h.01" /></>,
  loader: <path d="M12 3a9 9 0 1 0 9 9" />,
  eye: <><path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7z" /><circle cx="12" cy="12" r="3" /></>,
  chat: <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />,
  library: <><path d="M4 4v16M8 4v16M8 4h3v16H8z" /><path d="m13 5 4-1 4 15-4 1z" /></>,
  database: <><ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5" /><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></>,
  refresh: <path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5" />,
  download: <><path d="M12 4v11m0 0 4-4m-4 4-4-4" /><path d="M4 17v2a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-2" /></>,
  trash: <><path d="M4 7h16M10 11v6m4-6v6M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13M9 7V4h6v3" /></>,
};
type IconName = keyof typeof paths;
const Icon = ({ name, className = '' }: { name: IconName; className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>
);

export type DocumentKind = 'pdf' | 'image' | 'sheet' | 'code' | 'other';
export function documentKind(file: DocumentFile): DocumentKind {
  const type = file.file_type || '';
  const ext = (file.file_name || '').split('.').pop()?.toLowerCase() ?? '';
  if (type === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (type.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) return 'image';
  if (ext === 'csv') return 'sheet';
  if (['md', 'txt'].includes(ext)) return 'code';
  return 'other';
}
export type DocumentStatusValue = 'indexed' | 'not-indexed' | 'processing' | 'failed';
export function documentStatus(file: DocumentFile, indexedIds: string[] = [], indexingId: string | null = null): DocumentStatusValue {
  if (indexingId === file.id || file.ingestion_status === 'processing') return 'processing';
  if (file.ingestion_status === 'failed') return 'failed';
  if (indexedIds.includes(file.id) || file.indexed_at) return 'indexed';
  return 'not-indexed';
}
export function extractionLabel(file: Pick<DocumentFile, 'extraction_method'>): string | null {
  return file.extraction_method === 'ai' ? 'AI-extracted' : null;
}
function Status({ status }: { status: DocumentStatusValue }) {
  const map: Record<DocumentStatusValue, [IconName, string]> = { indexed: ['check', 'Indexed'], 'not-indexed': ['clock', 'Not indexed'], processing: ['loader', 'Processing'], failed: ['alert', 'Failed'] };
  const [icon, label] = map[status];
  return <span className={`doc-status ${status}`}><Icon name={icon} className={status === 'processing' ? 'spin' : ''} />{label}</span>;
}

export interface DocumentsPageProps {
  files?: DocumentFile[];
  selectedFiles?: string[];
  indexedIds?: string[];
  indexingId?: string | null;
  uploadProgress?: string;
  loading?: boolean;
  error?: string;
  wouldExceedLimit?: (fileId: string) => boolean;
  onToggleFile: (fileId: string) => void;
  onSelectFiles: (ids: string[]) => void;
  onIndexFile: (fileId: string) => void;
  onDeleteFile: (fileId: string) => Promise<boolean> | boolean;
  onUploadFile: (file: File) => Promise<void> | void;
  onRetryFile: (file: DocumentFile) => void;
  onRetryLoad?: () => void;
  onChatWithSelected: (ids: string[]) => void;
  onPreviewFile?: (file: DocumentFile) => void;
  onDownloadFile?: (file: DocumentFile) => void;
  onSelectForChat?: (fileId: string) => void;
}

export default function DocumentsPage({
  files = [], selectedFiles = [], indexedIds = [], indexingId = null, uploadProgress,
  loading = false, error = '', wouldExceedLimit = () => false,
  onToggleFile, onSelectFiles, onIndexFile, onDeleteFile, onUploadFile,
  onRetryFile, onRetryLoad, onChatWithSelected, onPreviewFile, onDownloadFile, onSelectForChat,
}: DocumentsPageProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [dragging, setDragging] = useState(false);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [menuPos, setMenuPos] = useState<CSSProperties | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DocumentFile | null>(null);
  const [deleting, setDeleting] = useState(false);
  const dragDepth = useRef(0);
  const selectAllRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuPanelRef = useRef<HTMLDivElement>(null);
  const statuses = useMemo(() => new Map(files.map((f) => [f.id, documentStatus(f, indexedIds, indexingId)])), [files, indexedIds, indexingId]);
  const indexedCount = files.filter((f) => statuses.get(f.id) === 'indexed').length;
  const visible = files.filter((file) => {
    if (!file.file_name.toLowerCase().includes(query.trim().toLowerCase())) return false;
    if (filter === 'all') return true;
    if (filter === 'pdf') return documentKind(file) === 'pdf';
    if (filter === 'images') return documentKind(file) === 'image';
    if (filter === 'text') return ['sheet', 'code', 'other'].includes(documentKind(file));
    return statuses.get(file.id) === filter;
  });
  const visibleSelected = visible.filter((f) => selectedFiles.includes(f.id)).length;
  const allVisibleSelected = visible.length > 0 && visibleSelected === visible.length;
  useEffect(() => { if (selectAllRef.current) selectAllRef.current.indeterminate = visibleSelected > 0 && !allVisibleSelected; }, [visibleSelected, allVisibleSelected]);
  useEffect(() => {
    if (!menuId) return undefined;
    const close = (e: PointerEvent) => {
      const target = e.target instanceof Node ? e.target : null;
      if (!menuRef.current?.contains(target) && !menuPanelRef.current?.contains(target)) setMenuId(null);
    };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuId(null); };
    const dismiss = () => setMenuId(null);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', key);
    // The menu is portalled with fixed coordinates; scrolling the
    // table or resizing would detach it from its row, so close it.
    document.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', key);
      document.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
    };
  }, [menuId]);
  const toggleMenu = (file: DocumentFile, event: MouseEvent<HTMLButtonElement>) => {
    if (menuId === file.id) { setMenuId(null); return; }
    const rect = event.currentTarget.getBoundingClientRect();
    const menuHeight = 248;
    const flipUp = rect.bottom + menuHeight > window.innerHeight && rect.top > menuHeight;
    setMenuPos({
      left: Math.max(8, Math.min(rect.right - 220, window.innerWidth - 228)),
      ...(flipUp ? { bottom: window.innerHeight - rect.top + 4 } : { top: rect.bottom + 4 }),
    });
    setMenuId(file.id);
  };
  const uploadMany = async (list: FileList | null | undefined) => { for (const file of Array.from(list || [])) await onUploadFile(file); };
  const toggleAll = () => {
    if (allVisibleSelected) onSelectFiles(selectedFiles.filter((id) => !visible.some((f) => f.id === id)));
    else onSelectFiles([...new Set([...selectedFiles, ...visible.map((f) => f.id)])]);
  };
  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const ok = await onDeleteFile(deleteTarget.id);
    setDeleting(false);
    if (ok !== false) setDeleteTarget(null);
  };
  // Skeletons are for genuine initial loading only: once documents
  // are loaded they stay visible during background revalidation.
  const showSkeleton = loading && files.length === 0;
  const hasProcessing = [...statuses.values()].includes('processing');
  const hasFailed = [...statuses.values()].includes('failed');
  const selectedNotIndexed = selectedFiles.some((id) => statuses.get(id) !== 'indexed');

  return (
    <section className="documents-page" aria-labelledby="documents-heading">
      <div className="documents-page-inner">
        <header className="documents-page-header">
          <div><h1 id="documents-heading">My Documents</h1><p>Manage your files and chat with your documents.</p></div>
          <input id="documents-upload-input" type="file" multiple accept={ACCEPTED_FILE_TYPES} hidden onChange={(e) => { uploadMany(e.target.files); e.target.value = ''; }} />
          <label className="documents-primary-btn" htmlFor="documents-upload-input"><Icon name="upload" />Upload files</label>
        </header>
        <div className="documents-stats" aria-label="Document statistics">
          {([['files', files.length, 'Total files'], ['check', indexedCount, 'Indexed'], ['clock', files.length - indexedCount, 'Not indexed']] as [IconName, number, string][]).map(([icon, value, label]) => (
            <article className="documents-stat" key={label}><Icon name={icon} /><strong>{showSkeleton ? '…' : value}</strong><span>{label}</span></article>
          ))}
        </div>
        <div className="documents-toolbar">
          <label className="documents-search"><Icon name="search" />
            <input type="search" aria-label="Search documents" placeholder="Search documents..." value={query} onChange={(e) => setQuery(e.target.value)} />
            {query && <button type="button" aria-label="Clear search" onClick={() => setQuery('')}><Icon name="x" /></button>}
          </label>
          <select aria-label="Filter documents" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">All files</option><option value="pdf">PDF</option><option value="images">Images</option>
            <option value="text">Text &amp; data</option><option value="indexed">Indexed</option><option value="not-indexed">Not indexed</option>
            {hasProcessing && <option value="processing">Processing</option>}
            {hasFailed && <option value="failed">Failed</option>}
          </select>
        </div>
        {error && <div className="documents-error" role="alert"><span>{error}</span><button type="button" onClick={onRetryLoad}>Retry</button></div>}
        {uploadProgress && <p className="documents-progress" role="status" aria-live="polite">{uploadProgress}</p>}
        <div className="documents-table-wrap">
          <table className="documents-table">
            <thead><tr>
              <th className="doc-check-col"><input ref={selectAllRef} type="checkbox" aria-label="Select all visible documents" checked={allVisibleSelected} disabled={!visible.length} onChange={toggleAll} /></th>
              <th>File name</th><th className="doc-status-col">Status</th><th className="doc-actions-col"><span className="sr-only">Actions</span></th>
            </tr></thead>
            <tbody>
              {showSkeleton ? Array.from({ length: 4 }, (_, i) => (
                <tr key={i} className="doc-skeleton-row" aria-hidden="true"><td><span /></td><td><span className="wide" /></td><td><span /></td><td /></tr>
              )) : visible.map((file) => {
                const selected = selectedFiles.includes(file.id);
                const kind = documentKind(file);
                const status = statuses.get(file.id) ?? 'not-indexed';
                const icon = kind === 'image' ? 'image' : kind === 'sheet' ? 'sheet' : kind === 'code' ? 'code' : 'files';
                return (
                  <tr key={file.id} className={selected ? 'selected' : ''}>
                    <td><input type="checkbox" aria-label={`Select document ${file.file_name}`} checked={selected} disabled={!selected && wouldExceedLimit(file.id)} onChange={() => onToggleFile(file.id)} /></td>
                    <td><div className="doc-file-cell">
                      <span className={`doc-file-icon ${kind}`}><Icon name={icon} /></span>
                      <span className="doc-file-text"><strong title={file.file_name}>{file.file_name}</strong>
                        <small>{formatBytes(file.file_size || 0)}{file.token_estimate != null && Number.isFinite(file.token_estimate) ? ` · ${file.token_estimate.toLocaleString()} tokens` : ''}{file.page_count ? ` · ${file.page_count} pages` : ''}{extractionLabel(file) ? ` · ${extractionLabel(file)}` : ''}</small>
                      </span></div></td>
                    <td><Status status={status} /></td>
                    <td className="doc-actions-cell">
                      <div className="doc-menu-wrap" ref={menuId === file.id ? menuRef : null}>
                        <button type="button" className="doc-icon-btn" aria-label={`Actions for ${file.file_name}`} aria-haspopup="menu" aria-expanded={menuId === file.id} onClick={(e) => toggleMenu(file, e)}>
                          <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><circle cx="12" cy="5" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="12" cy="19" r="1.7" /></svg>
                        </button>
                        {menuId === file.id && menuPos && createPortal(
                          <div className="doc-menu" ref={menuPanelRef} style={menuPos} role="menu" aria-label={`Document actions for ${file.file_name}`}>
                            {onPreviewFile && <button role="menuitem" onClick={() => { setMenuId(null); onPreviewFile(file); }}><Icon name="eye" />Preview document</button>}
                            <button role="menuitem" onClick={() => { setMenuId(null); onChatWithSelected([file.id]); }}><Icon name="chat" />Chat with document</button>
                            {onSelectForChat && !selected && <button role="menuitem" onClick={() => { setMenuId(null); onSelectForChat(file.id); }}><Icon name="library" />Select for chat</button>}
                            <hr />
                            {status === 'failed' && file.storage_path
                              ? <button role="menuitem" onClick={() => { setMenuId(null); onRetryFile(file); }}><Icon name="refresh" />Retry processing</button>
                              : <button role="menuitem" disabled={status === 'processing'} onClick={() => { setMenuId(null); onIndexFile(file.id); }}><Icon name={status === 'indexed' ? 'refresh' : 'database'} />{status === 'indexed' ? 'Re-index' : 'Index'}</button>}
                            {onDownloadFile && file.storage_path && <button role="menuitem" onClick={() => { setMenuId(null); onDownloadFile(file); }}><Icon name="download" />Download</button>}
                            <hr />
                            <button role="menuitem" className="destructive" onClick={() => { setMenuId(null); setDeleteTarget(file); }}><Icon name="trash" />Delete document</button>
                          </div>, document.body)}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!showSkeleton && !error && visible.length === 0 && (
            <div className="documents-empty-state">
              <h2>{files.length === 0 ? 'No documents yet' : 'No matching documents'}</h2>
              <p>{files.length === 0 ? 'Upload your first document to start asking questions.' : 'Try adjusting your search or filters.'}</p>
              {files.length > 0 && <button type="button" onClick={() => { setQuery(''); setFilter('all'); }}>Clear search and filters</button>}
            </div>
          )}
        </div>
        <div className="documents-selection-bar">
          <span>{selectedFiles.length} selected · {files.length} {files.length === 1 ? 'document' : 'documents'}{selectedNotIndexed ? ' · Indexing is optional; local search still works.' : ''}</span>
          <button type="button" className="documents-chat-selected" disabled={!selectedFiles.length} onClick={() => onChatWithSelected(selectedFiles)}><Icon name="chat" />Chat with selected</button>
        </div>
        <label className={`documents-dropzone${dragging ? ' dragging' : ''}`} htmlFor="documents-upload-input" aria-label="Drag and drop your files here or browse files from your device"
          onDragEnter={(e) => { e.preventDefault(); dragDepth.current += 1; setDragging(true); }}
          onDragOver={(e) => e.preventDefault()}
          onDragLeave={() => { dragDepth.current -= 1; if (dragDepth.current <= 0) setDragging(false); }}
          onDrop={(e) => { e.preventDefault(); dragDepth.current = 0; setDragging(false); uploadMany(e.dataTransfer?.files); }}>
          <Icon name="cloud" /><strong>Drag and drop your files here</strong><span>or browse files from your device</span>
          <small>PDF, PNG, JPEG, WebP, GIF, TXT, MD or CSV</small>
        </label>
      </div>
      {deleteTarget && (
        <div className="doc-dialog-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setDeleteTarget(null); }}>
          <div className="doc-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-doc-title" aria-describedby="delete-doc-desc">
            <h2 id="delete-doc-title">Delete document?</h2>
            <p id="delete-doc-desc">Are you sure you want to delete <strong>{deleteTarget.file_name}</strong>? This removes the document, its stored original and indexed content, and blanks citations that pointed to it.</p>
            <div><button type="button" autoFocus onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button type="button" className="doc-delete-confirm" disabled={deleting} onClick={confirmDelete}>{deleting ? 'Deleting...' : 'Delete document'}</button></div>
          </div>
        </div>
      )}
    </section>
  );
}
