import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import type { Citation, DocumentFile } from '../../types/domain';
import type { ExcerptHighlight } from '../../utils/pdfHighlight.ts';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { docChatRepository } from '../../data/docchatRepository';
import { restoreFlattenedMarkdown, safeMarkdownComponents } from '../../utils/safeMarkdown.tsx';
import { excerptHighlights } from '../../utils/pdfHighlight.ts';

const ZOOMS = [75, 100, 125, 150, 200];
const iconProps = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;
const I = {
  file: <svg {...iconProps}><path d="M15 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M15 3v5h5" /></svg>,
  copy: <svg {...iconProps} data-icon="copy"><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>,
  check: <svg {...iconProps} data-icon="check"><path d="M20 6 9 17l-5-5" /></svg>,
  warn: <svg {...iconProps}><path d="M15 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M15 3v5h5M12 11v4m0 3h.01" /></svg>,
  chevL: <svg {...iconProps}><path d="m15 6-6 6 6 6" /></svg>,
  chevR: <svg {...iconProps}><path d="m9 6 6 6-6 6" /></svg>,
  chevD: <svg {...iconProps}><path d="m6 9 6 6 6-6" /></svg>,
  external: <svg {...iconProps} data-icon="external-link"><path d="M15 3h6v6" /><path d="M10 14 21 3" /><path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5" /></svg>,
};

const EXCERPT_MIN_HEIGHT = 72;
const EXCERPT_DEFAULT_HEIGHT = 168;
const PDF_MIN_HEIGHT = 180;
function formatBytes(n: number | null | undefined): string | null {
  if (n == null || !Number.isFinite(n)) return null;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

interface StoredView {
  citationKey?: unknown;
  page?: unknown;
  zoom?: unknown;
}

function readView(key: string | undefined): StoredView {
  try {
    if (!key) return {};
    const parsed: unknown = JSON.parse(sessionStorage.getItem(key) || 'null');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch { return {}; }
}

export type ViewerCitation = Partial<Citation> & {
  file_name?: string;
  page_number?: number;
  chunk_index?: number;
};

export interface DocumentViewerProps {
  file: DocumentFile | null;
  citation?: ViewerCitation | null;
  onClose: () => void;
  panelResizing?: boolean;
  preferenceKey?: string;
}

type PdfStatus = 'idle' | 'ready' | 'error';
interface PdfState {
  fileId: string | null;
  status: PdfStatus;
  total: number | null;
  highlights: ExcerptHighlight[];
}
function DocumentViewer({ file, citation, onClose, panelResizing = false, preferenceKey }: DocumentViewerProps) {
  const citedPage = citation?.pageNumber ?? citation?.page_number ?? 1;
  const citationKey = `${citation?.documentId ?? ''}:${citation?.chunkIndex ?? citation?.chunk_index ?? ''}:${citedPage}`;
  const [pageState, setPageState] = useState(() => {
    const stored = readView(preferenceKey);
    const saved = stored.citationKey === citationKey ? stored.page : null;
    return { key: citationKey, page: typeof saved === 'number' && Number.isInteger(saved) && saved > 0 && (!file?.page_count || saved <= file.page_count) ? saved : citedPage };
  });
  const page = pageState.key === citationKey ? pageState.page : citedPage;
  const setPage = (next: number) => setPageState({ key: citationKey, page: next });
  const [zoom, setZoom] = useState<number | 'fit'>(() => {
    const saved = readView(preferenceKey).zoom;
    return typeof saved === 'number' && ZOOMS.includes(saved) ? saved : 'fit';
  });
  useEffect(() => {
    if (!preferenceKey) return;
    try { sessionStorage.setItem(preferenceKey, JSON.stringify({ page, zoom, citationKey })); } catch { /* optional preference */ }
  }, [preferenceKey, page, zoom, citationKey]);
  const [attempt, setAttempt] = useState(0);
  const [signed, setSigned] = useState<{ fileId: string | null; url: string | null; error: boolean }>({ fileId: null, url: null, error: false });
  const [pdfState, setPdfState] = useState<PdfState>({ fileId: null, status: 'idle', total: null, highlights: [] });
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const pdfRef = useRef<PDFDocumentProxy | null>(null);
  const viewerRef = useRef<HTMLElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const excerptScrollRef = useRef<HTMLDivElement>(null);
  // Excerpt/PDF split: the excerpt scroll height is the user's
  // preferred split, restored on refresh and kept while collapsed.
  const [excerptOpen, setExcerptOpen] = useState(true);
  const [excerptHeight, setExcerptHeight] = useState(() => {
    try {
      const stored = Number(window.localStorage.getItem('docchat-excerpt-height'));
      if (Number.isFinite(stored) && stored > 0) {
        return Math.max(EXCERPT_MIN_HEIGHT, Math.min(560, Math.round(stored)));
      }
    } catch { /* storage unavailable: fall through to default */ }
    return EXCERPT_DEFAULT_HEIGHT;
  });
  const [excerptDragging, setExcerptDragging] = useState(false);
  const [excerptMax, setExcerptMax] = useState(480);
  const [renderTick, setRenderTick] = useState(0);
  const panelResizingRef = useRef(panelResizing);
  const zoomRef = useRef(zoom);
  const stageWidthRef = useRef(0);
  const pendingFitRef = useRef(false);
  const fitTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [excerptCopy, setExcerptCopy] = useState<{ content: string | null | undefined; state: 'idle' | 'copied' | 'failed' }>({ content: null, state: 'idle' });
  const excerptCopyState = excerptCopy.content === citation?.content ? excerptCopy.state : 'idle';
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => {
    clearTimeout(timerRef.current);
    clearTimeout(fitTimerRef.current);
  }, []);

  const isPdf = file?.file_type === 'application/pdf' || /\.pdf$/i.test(file?.file_name || '');
  const isImage = /^image\//.test(file?.file_type || '');
  const totalPages = pdfState.fileId === file?.id && pdfState.total ? pdfState.total : file?.page_count || null;
  const signedUrl = signed.fileId === file?.id ? signed.url : null;

  // Measured outside render for the divider's aria range: the
  // largest excerpt that leaves header, heading, toolbar and a
  // usable PDF area visible.
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return undefined;
    const update = () => {
      if (!viewer.clientHeight) return;
      const summary = viewer.querySelector<HTMLElement>('.document-viewer-excerpt summary');
      const reserved = (headerRef.current?.offsetHeight || 0)
        + (summary?.offsetHeight || 0)
        + (toolbarRef.current?.offsetHeight || 0)
        + PDF_MIN_HEIGHT + 34;
      const next = Math.max(
        EXCERPT_MIN_HEIGHT,
        Math.min(560, viewer.clientHeight - reserved)
      );
      setExcerptMax((prev) => (prev === next ? prev : next));
    };
    update();
    window.addEventListener('resize', update);
    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(update);
      observer.observe(viewer);
    }
    return () => {
      window.removeEventListener('resize', update);
      observer?.disconnect();
    };
  }, [file?.id, excerptOpen, isPdf]);

  useEffect(() => {
    let cancelled = false;
    if (!file?.storage_path) return undefined;
    const fileId = file.id;
    docChatRepository.createSignedDocumentUrl(file.storage_path)
      .then((url) => { if (!cancelled) setSigned({ fileId, url, error: !url }); })
      .catch(() => { if (!cancelled) setSigned({ fileId, url: null, error: true }); });
    return () => { cancelled = true; };
  }, [file?.id, file?.storage_path, attempt]);

  // Embedded rendering: the signed Supabase URL cannot be framed
  // (CSP frame-src allows only the CAPTCHA origin, which produced the
  // browser broken-document icon). Fetch the bytes instead
  // (connect-src already allows Supabase) and render with PDF.js on
  // canvas, keeping the private bucket and signed-URL access model.
  useEffect(() => {
    if (!signedUrl || !isPdf) return undefined;
    let cancelled = false;
    let task: PDFDocumentLoadingTask | undefined;
    const fileId = file?.id ?? '';
    (async () => {
      try {
        const [pdfjs, worker] = await Promise.all([
          import('pdfjs-dist'),
          import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
        ]);
        pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
        const res = await fetch(signedUrl);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.arrayBuffer();
        if (cancelled) return;
        task = pdfjs.getDocument({ data, standardFontDataUrl: '/pdfjs/standard_fonts/', cMapUrl: '/pdfjs/cmaps/', cMapPacked: true });
        const pdf = await task.promise;
        if (cancelled) { pdf.destroy(); return; }
        pdfRef.current = pdf;
        setPdfState({ fileId, status: 'ready', total: pdf.numPages, highlights: [] });
      } catch {
        if (!cancelled) setPdfState({ fileId, status: 'error', total: null, highlights: [] });
      }
    })();
    return () => { cancelled = true; task?.destroy?.(); pdfRef.current?.destroy?.(); pdfRef.current = null; };
  }, [signedUrl, isPdf, file?.id]);

  useEffect(() => {
    if (!signedUrl || !isImage) return undefined;
    let cancelled = false; let objectUrl: string | undefined;
    fetch(signedUrl).then((r) => { if (!r.ok) throw new Error(); return r.blob(); })
      .then((blob) => { if (!cancelled) { objectUrl = URL.createObjectURL(blob); setImageUrl(objectUrl); } })
      .catch(() => { if (!cancelled) setPdfState({ fileId: file?.id ?? null, status: 'error', total: null, highlights: [] }); });
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); setImageUrl(null); };
  }, [signedUrl, isImage, file?.id]);

  // A height preferred on a taller window is clamped to this one
  // so the toolbar and PDF area stay reachable; storage keeps the
  // original preference.
  useEffect(() => {
    if (viewerRef.current?.clientHeight && excerptHeight > excerptMax) {
      setExcerptHeight(excerptMax);
    }
  }, [excerptMax, excerptHeight]);

  // Fit-width rendering follows the stage width, but never during a
  // panel drag: width changes are noted while dragging and the page
  // re-renders once, about 120ms after the resize settles. Height
  // changes (excerpt split) do not re-render the PDF at all.
  const scheduleFitRender = useCallback(() => {
    if (zoomRef.current !== 'fit') return;
    clearTimeout(fitTimerRef.current);
    fitTimerRef.current = setTimeout(() => {
      pendingFitRef.current = false;
      setRenderTick((tick) => tick + 1);
    }, 120);
  }, []);
  useEffect(() => { zoomRef.current = zoom; }, [zoom]);
  useEffect(() => {
    panelResizingRef.current = panelResizing;
    if (!panelResizing && pendingFitRef.current) scheduleFitRender();
  }, [panelResizing, scheduleFitRender]);
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === 'undefined') return undefined;
    stageWidthRef.current = stage.clientWidth;
    const observer = new ResizeObserver(() => {
      const width = stage.clientWidth;
      if (Math.abs(width - stageWidthRef.current) < 1) return;
      stageWidthRef.current = width;
      pendingFitRef.current = true;
      if (!panelResizingRef.current) scheduleFitRender();
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, [scheduleFitRender, file?.id]);

  useEffect(() => {
    const pdf = pdfRef.current;
    if (!pdf || pdfState.status !== 'ready' || !canvasRef.current) return undefined;
    let cancelled = false; let renderTask: RenderTask | undefined;
    (async () => {
      try {
        const pdfPage = await pdf.getPage(Math.min(page, pdf.numPages));
        const base = pdfPage.getViewport({ scale: 1 });
        const stageWidth = stageRef.current?.clientWidth ? stageRef.current.clientWidth - 32 : base.width;
        const scale = zoom === 'fit' ? Math.max(0.25, stageWidth / base.width) : zoom / 100;
        const viewport = pdfPage.getViewport({ scale });
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        const ratio = window.devicePixelRatio || 1;
        canvas.width = Math.floor(viewport.width * ratio);
        canvas.height = Math.floor(viewport.height * ratio);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        renderTask = pdfPage.render({ canvasContext: ctx, viewport });
        await renderTask.promise;
        if (cancelled) return;
        if (page === citedPage && citation?.content) {
          const text = await pdfPage.getTextContent();
          const unit = pdfPage.getViewport({ scale: 1 });
          // Item transforms are in unscaled page space; y grows upward
          // there, so convert against the unscaled viewport height.
          const items = text.items.map((it) => ('str' in it
            ? { ...it, transform: [...it.transform.slice(0, 4), it.transform[4] ?? 0, unit.height - (it.transform[5] ?? 0)] }
            : { str: '', transform: [0, 0, 0, 0, 0, 0] }));
          if (!cancelled) setPdfState((s) => ({ ...s, highlights: excerptHighlights(items, citation.content, unit) }));
        } else if (!cancelled) {
          setPdfState((s) => (s.highlights.length ? { ...s, highlights: [] } : s));
        }
      } catch (err) {
        const name = err && typeof err === 'object' && 'name' in err ? err.name : null;
        if (!cancelled && name !== 'RenderingCancelledException') {
          setPdfState((s) => ({ ...s, status: 'error' }));
        }
      }
    })();
    return () => { cancelled = true; renderTask?.cancel?.(); };
  }, [pdfState.status, page, zoom, citedPage, citation?.content, renderTick]);

  if (!file) return null;
  const clampPage = (next: number) => {
    const v = Number.isFinite(next) ? Math.round(next) : 1;
    setPage(Math.max(1, totalPages ? Math.min(v, totalPages) : v));
    // Manual navigation starts the new page at the top. Opening a
    // citation does not go through here, so the cited page and its
    // position are preserved.
    if (stageRef.current) {
      stageRef.current.scrollTop = 0;
      stageRef.current.scrollLeft = 0;
    }
  };
  // Largest excerpt that still leaves the header, excerpt heading,
  // toolbar, divider and a usable PDF area on screen.
  const excerptMaxHeight = () => {
    const viewer = viewerRef.current;
    if (!viewer?.clientHeight) return 480;
    const summary = viewer.querySelector<HTMLElement>('.document-viewer-excerpt summary');
    const reserved = (headerRef.current?.offsetHeight || 0)
      + (summary?.offsetHeight || 0)
      + (toolbarRef.current?.offsetHeight || 0)
      + PDF_MIN_HEIGHT + 34;
    return Math.max(EXCERPT_MIN_HEIGHT, Math.min(560, viewer.clientHeight - reserved));
  };
  const clampExcerptHeight = (height: number) => (Number.isFinite(height)
    ? Math.round(Math.max(EXCERPT_MIN_HEIGHT, Math.min(excerptMaxHeight(), height)))
    : excerptHeight);
  const persistExcerptHeight = (height: number) => {
    try {
      window.localStorage.setItem('docchat-excerpt-height', String(height));
    } catch { /* storage unavailable: state still works for the session */ }
  };
  const commitExcerptHeight = (height: number) => {
    const next = clampExcerptHeight(height);
    setExcerptHeight(next);
    persistExcerptHeight(next);
    return next;
  };
  const onExcerptDividerPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const divider = event.currentTarget;
    const startY = event.clientY;
    const startHeight = excerptHeight;
    // Like the panel divider, the height is written straight to the
    // excerpt scroll node during the drag and committed to state
    // (and storage) once on release, so neither scroll area
    // re-renders mid-drag and the PDF is never reloaded.
    let latest = startHeight;
    setExcerptDragging(true);
    const move = (e: globalThis.PointerEvent) => {
      latest = clampExcerptHeight(startHeight + e.clientY - startY);
      if (excerptScrollRef.current) {
        excerptScrollRef.current.style.height = `${latest}px`;
      }
      divider?.setAttribute('aria-valuenow', String(latest));
    };
    const up = () => {
      setExcerptDragging(false);
      commitExcerptHeight(latest);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
  const onExcerptDividerKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 40 : 16;
    let next: number | null = null;
    if (event.key === 'ArrowDown') next = excerptHeight + step;
    else if (event.key === 'ArrowUp') next = excerptHeight - step;
    else if (event.key === 'Home') next = EXCERPT_MIN_HEIGHT;
    else if (event.key === 'End') next = excerptMaxHeight();
    if (next === null) return;
    event.preventDefault();
    commitExcerptHeight(next);
  };
  const stepZoom = (dir: number) => {
    const current = zoom === 'fit' ? 100 : zoom;
    const idx = ZOOMS.reduce((best, z, i) => (Math.abs(z - current) < Math.abs(ZOOMS[best] - current) ? i : best), 0);
    setZoom(ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, idx + dir))]);
  };
  const excerpt = citation?.content?.trim();
  const section = citation ? (citation.chunkIndex ?? citation.chunk_index) : null;
  const excerptPartial = Boolean(excerpt && (citation?.truncated || (excerpt.length >= 2000 && !/[.!?…]["')\]]?$/.test(excerpt))));
  const status = !file.storage_path ? 'unavailable'
    : signed.error || (pdfState.fileId === file.id && pdfState.status === 'error') ? 'error'
    : isPdf ? (pdfState.fileId === file.id && pdfState.status !== 'idle' ? pdfState.status : 'loading')
    : isImage ? (imageUrl ? 'ready' : 'loading')
    : 'unavailable';
  const meta = [isPdf ? 'PDF' : file.file_type, formatBytes(file.file_size), totalPages ? `${totalPages} pages` : null].filter(Boolean).join(' · ');

  return (
    <aside ref={viewerRef} className={`document-viewer${excerptDragging ? ' excerpt-dragging' : ''}`} aria-label={`Document viewer ${file.file_name}`}>
      <div className="document-viewer-header" ref={headerRef}>
        <span className="document-viewer-fileicon" aria-hidden="true">{I.file}</span>
        <span className="document-viewer-titlewrap">
          <span className="document-viewer-title" title={file.file_name}>{file.file_name}</span>
          {meta && <small className="document-viewer-filemeta">{meta}</small>}
        </span>
        <span className="document-viewer-header-actions">
          {signedUrl && <a className="document-viewer-open" href={signedUrl} target="_blank" rel="noreferrer" aria-label="Open document in new tab"><span>Open PDF</span>{I.external}</a>}
          <button type="button" className="document-viewer-close" onClick={onClose} aria-label="Close document viewer" title="Close viewer">×</button>
        </span>
      </div>

      {excerpt && (
        <details
          className="document-viewer-excerpt"
          open={excerptOpen}
        >
          <summary
            onClick={(e) => {
              e.preventDefault();
              setExcerptOpen((open) => !open);
            }}
          >
            <strong>
              Cited excerpt
              {citation?.pageNumber || citation?.page_number ? (
                <>
                  {' · cited page '}
                  <button
                    type="button"
                    className="cited-page-btn"
                    aria-label={`Go to cited page ${citedPage}`}
                    title={`Go to cited page ${citedPage}`}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      clampPage(citedPage);
                    }}
                  >{citedPage}</button>
                  {page !== citedPage ? ` (viewing page ${page})` : ''}
                </>
              ) : section !== null && section !== undefined ? ` · section ${section + 1}` : ''}
            </strong>
            <span className="document-viewer-excerpt-chevron" aria-hidden="true">{I.chevD}</span>
          </summary>
          <div className="document-viewer-excerpt-content">
          <div
            className="document-viewer-excerpt-scroll"
            ref={excerptScrollRef}
            style={{ height: `${excerptHeight}px` }}
          >
            <div className="document-viewer-excerpt-body">
              <ReactMarkdown remarkPlugins={[remarkGfm]} components={safeMarkdownComponents}>
                {restoreFlattenedMarkdown(excerpt)}
              </ReactMarkdown>
            </div>
            {excerptPartial && <p className="document-viewer-partial">This is a partial excerpt. Only part of the cited section is stored.</p>}
          </div>
            <button
              type="button"
              className={`excerpt-copy-btn copy-feedback-btn${excerptCopyState === 'copied' ? ' copied' : ''}`}
              aria-label={excerptCopyState === 'copied' ? 'Excerpt copied' : 'Copy cited excerpt'}
              title={excerptCopyState === 'idle' ? 'Copy excerpt' : undefined}
              data-tooltip={excerptCopyState === 'copied' ? 'Copied' : excerptCopyState === 'failed' ? 'Could not copy' : undefined}
              onClick={async () => {
                try { await navigator.clipboard.writeText(excerpt); setExcerptCopy({ content: citation?.content, state: 'copied' }); }
                catch { setExcerptCopy({ content: citation?.content, state: 'failed' }); }
                clearTimeout(timerRef.current);
                timerRef.current = setTimeout(() => setExcerptCopy({ content: citation?.content, state: 'idle' }), 2000);
              }}
            >{excerptCopyState === 'copied' ? I.check : I.copy}</button>
          </div>
        </details>
      )}

      {excerpt && excerptOpen && (
        <div
          className="excerpt-divider"
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize cited excerpt"
          aria-valuemin={EXCERPT_MIN_HEIGHT}
          aria-valuemax={Math.max(excerptHeight, excerptMax)}
          aria-valuenow={excerptHeight}
          tabIndex={0}
          onPointerDown={onExcerptDividerPointerDown}
          onKeyDown={onExcerptDividerKeyDown}
        />
      )}

      {isPdf && file.storage_path && (
        <div className="document-viewer-toolbar" ref={toolbarRef}>
          <button type="button" className="pdf-tool-btn" aria-label="Previous page" disabled={page <= 1} onClick={() => clampPage(page - 1)}>{I.chevL}</button>
          <label className="document-viewer-page">
            <input aria-label="Page number" type="number" min="1" max={totalPages || undefined} value={page} onChange={(e) => clampPage(Number(e.target.value))} />
            <span>/ {totalPages || '–'}</span>
          </label>
          <button type="button" className="pdf-tool-btn" aria-label="Next page" disabled={totalPages ? page >= totalPages : false} onClick={() => clampPage(page + 1)}>{I.chevR}</button>
          <span className="document-viewer-toolbar-sep" aria-hidden="true" />
          <span className="pdf-zoom-controls">
            <button type="button" className="pdf-tool-btn" aria-label="Zoom out" disabled={zoom === ZOOMS[0]} onClick={() => stepZoom(-1)}>−</button>
            <span className="pdf-zoom-selectwrap">
              <select className="pdf-zoom-select" aria-label="Zoom level" value={zoom} onChange={(e) => setZoom(e.target.value === 'fit' ? 'fit' : Number(e.target.value))}>
                {ZOOMS.map((z) => <option key={z} value={z}>{z}%</option>)}
                <option value="fit">Fit width</option>
              </select>
              <span className="pdf-zoom-chevron" aria-hidden="true">{I.chevD}</span>
            </span>
            <button type="button" className="pdf-tool-btn" aria-label="Zoom in" disabled={zoom === ZOOMS[ZOOMS.length - 1]} onClick={() => stepZoom(1)}>+</button>
          </span>
        </div>
      )}

      <div className="document-viewer-scroll" ref={stageRef}>
        <h2 className="sr-only">Source preview</h2>
        {status === 'loading' && (
          <div className="pdf-skeleton" role="status" aria-label="Loading document preview">
            <span /><span /><span /><span />
          </div>
        )}
        {status === 'unavailable' && (
          <p className="document-viewer-note">{excerpt
            ? 'The original file is not stored for this document, so only the cited excerpt above can be shown.'
            : 'This source is unavailable: neither the original file nor a cited excerpt is stored for it.'}</p>
        )}
        {status === 'error' && (
          <div className="pdf-error" role="alert">
            <span className="pdf-error-icon" aria-hidden="true">{I.warn}</span>
            <strong>Unable to load document preview</strong>
            <span className="pdf-error-actions">
              <button type="button" onClick={() => setAttempt((a) => a + 1)}>Retry</button>
              {signedUrl && <a className="document-viewer-open" href={signedUrl} target="_blank" rel="noreferrer" aria-label="Open document in new tab"><span>Open PDF</span>{I.external}</a>}
            </span>
          </div>
        )}
        {isPdf && status !== 'error' && status !== 'unavailable' && (
          <div className="pdf-page-wrap" style={{ visibility: status === 'ready' ? 'visible' : 'hidden' }}>
            <canvas ref={canvasRef} className="pdf-page-canvas" aria-label={`${file.file_name} page ${page}`} />
            {pdfState.highlights.map((h, i) => (
              <span key={i} className="pdf-highlight" aria-hidden="true" style={{ left: `${h.left}%`, top: `${h.top}%`, width: `${h.width}%`, height: `${h.height}%` }} />
            ))}
          </div>
        )}
        {isImage && imageUrl && <img className="document-viewer-image" src={imageUrl} alt={file.file_name} />}
      </div>
    </aside>
  );
}
export default DocumentViewer;
