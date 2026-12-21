import { useEffect, useState } from 'react';
import { docChatRepository } from '../../data/docchatRepository';

const ZOOMS = [50, 75, 100, 125, 150, 200];

function DocumentViewer({ file, citation, onClose }) {
  const totalPages = file?.page_count || null;
  const citedPage = citation?.pageNumber ?? citation?.page_number ?? 1;
  const [page, setPage] = useState(citedPage);
  const [zoom, setZoom] = useState(100);
  const [signedUrl, setSignedUrl] = useState(null);
  const [status, setStatus] = useState(file?.storage_path ? 'loading' : 'unavailable');

  useEffect(() => {
    let cancelled = false;
    if (!file?.storage_path) return undefined;
    docChatRepository.createSignedDocumentUrl(file.storage_path)
      .then((url) => {
        if (cancelled) return;
        setSignedUrl(url);
        setStatus(url ? 'ready' : 'unavailable');
      })
      .catch(() => { if (!cancelled) setStatus('error'); });
    return () => { cancelled = true; };
  }, [file?.id, file?.storage_path]);

  if (!file) return null;
  const clampPage = (next) => {
    const value = Number.isFinite(next) ? Math.round(next) : 1;
    setPage(Math.max(1, totalPages ? Math.min(value, totalPages) : value));
  };
  const viewerSrc = signedUrl
    ? `${signedUrl}#page=${page}&zoom=${zoom}`
    : null;
  const excerpt = citation?.content?.trim();
  const section = citation ? (citation.chunkIndex ?? citation.chunk_index) : null;
  const isPaginated =
    Boolean(file.storage_path) &&
    (file.file_type === 'application/pdf' ||
      /\.pdf$/i.test(file.file_name || '') ||
      Number.isInteger(file.page_count));

  return (
    <aside className="document-viewer" aria-label={`Document viewer ${file.file_name}`}>
      <div className="document-viewer-header">
        <span className="document-viewer-title" title={file.file_name}>
          <span aria-hidden="true">▤</span> {file.file_name}
        </span>
        <span className="document-viewer-header-actions">
          {signedUrl && (
            <a href={signedUrl} target="_blank" rel="noreferrer" aria-label="Open document in new tab" title="Open in new tab">↗</a>
          )}
          <button type="button" onClick={onClose} aria-label="Close document viewer" title="Close viewer">×</button>
        </span>
      </div>

      {isPaginated && (
      <div className="document-viewer-toolbar">
        <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => clampPage(page - 1)}>‹</button>
        <label className="document-viewer-page">
          <input
            aria-label="Page number"
            type="number"
            min="1"
            max={totalPages || undefined}
            value={page}
            onChange={(e) => clampPage(Number(e.target.value))}
          />
          <span>/ {totalPages || '–'}</span>
        </label>
        <button type="button" aria-label="Next page" disabled={totalPages ? page >= totalPages : false} onClick={() => clampPage(page + 1)}>›</button>
        <span className="document-viewer-toolbar-sep" aria-hidden="true" />
        <button type="button" aria-label="Zoom out" disabled={zoom <= ZOOMS[0]} onClick={() => setZoom(ZOOMS[Math.max(0, ZOOMS.indexOf(zoom) - 1)])}>−</button>
        <select aria-label="Zoom level" value={zoom} onChange={(e) => setZoom(Number(e.target.value))}>
          {ZOOMS.map((z) => <option key={z} value={z}>{z}%</option>)}
        </select>
        <button type="button" aria-label="Zoom in" disabled={zoom >= ZOOMS[ZOOMS.length - 1]} onClick={() => setZoom(ZOOMS[Math.min(ZOOMS.length - 1, ZOOMS.indexOf(zoom) + 1)])}>+</button>
      </div>
      )}

      {excerpt && (
        <div className="document-viewer-excerpt">
          <strong>Cited excerpt{citation?.pageNumber || citation?.page_number ? ` · page ${citedPage}` : section !== null && section !== undefined ? ` · section ${section + 1}` : ''}</strong>
          <mark>{excerpt}</mark>
        </div>
      )}

      <div className="document-viewer-body">
        {status === 'loading' && <p className="document-viewer-note" role="status">Loading document…</p>}
        {status === 'unavailable' && (
          <p className="document-viewer-note">
            {excerpt
              ? 'The original file is not stored for this document, so only the cited excerpt above can be shown.'
              : 'This source is unavailable: neither the original file nor a cited excerpt is stored for it.'}
          </p>
        )}
        {status === 'error' && (
          <p className="document-viewer-note" role="alert">Could not load the original file. Try closing and reopening the viewer.</p>
        )}
        {status === 'ready' && viewerSrc && (
          <iframe
            key={`${page}-${zoom}`}
            title={`${file.file_name} page ${page}`}
            src={viewerSrc}
            className="document-viewer-frame"
          />
        )}
      </div>
    </aside>
  );
}

export default DocumentViewer;
