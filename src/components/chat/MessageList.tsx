import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Components } from 'react-markdown';
import type { ChatMessage, Citation } from '../../types/domain';
import type { LoadStatus } from '../../hooks/useDocChat';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Chip } from '../ui';
import { safeMarkdownComponents } from '../../utils/safeMarkdown.tsx';
import {
  extractCitationNumbers,
  formatCitationSource,
  stripInternalRagMarkup,
} from '../../../shared/rag.mjs';

export const SAMPLE_PROMPTS = [
  'Summarise my documents',
  'Find important deadlines',
  'Extract key information',
];

const PROMPT_ICONS = [
  // align-left
  <><path d="M15 12H3" /><path d="M17 18H3" /><path d="M21 6H3" /></>,
  // calendar-days
  <><path d="M8 2v4" /><path d="M16 2v4" /><rect width="18" height="18" x="3" y="4" rx="2" /><path d="M3 10h18" /><path d="M8 14h.01" /><path d="M12 14h.01" /><path d="M16 14h.01" /></>,
  // list-checks
  <><path d="m3 17 2 2 4-4" /><path d="m3 7 2 2 4-4" /><path d="M13 6h8" /><path d="M13 12h8" /><path d="M13 18h8" /></>,
];

const ANCHOR_OFFSET = 24;
const BOTTOM_THRESHOLD = 160;

export type MessageCitation = Citation & {
  fileId?: string;
  file_id?: string;
  file_name?: string;
  page_number?: number;
  chunk_index?: number;
};

export type ListMessage = Omit<ChatMessage, 'citations'> & {
  citations?: MessageCitation[];
};

function messageKey(msg: ListMessage, index: number): string {
  return msg.id || `${msg.role}-${index}`;
}

// Lucide outline icons (copy / check / refresh-cw), inlined to match
// the rest of the workspace without adding a dependency.
function ActionIcon({ name, children }: { name: string; children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      data-icon={name}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

const CopyIcon = () => (
  <ActionIcon name="copy">
    <rect x="9" y="9" width="13" height="13" rx="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </ActionIcon>
);

const CheckIcon = () => (
  <ActionIcon name="check">
    <path d="M20 6 9 17l-5-5" />
  </ActionIcon>
);

const RefreshIcon = () => (
  <ActionIcon name="refresh-cw">
    <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
    <path d="M21 3v5h-5" />
    <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
    <path d="M8 16H3v5" />
  </ActionIcon>
);

interface MessageItemProps {
  msg: ListMessage;
  isLatest: boolean;
  isLatestUser: boolean;
  generating: boolean;
  copied: boolean;
  onCopy?: (content: string, messageId: string) => Promise<boolean> | boolean;
  onRegenerate?: () => void;
  onOpenCitation?: (citation: MessageCitation) => void;
}

const MessageItem = memo(function MessageItem({
  msg,
  isLatest,
  isLatestUser,
  generating,
  copied,
  onCopy,
  onRegenerate,
  onOpenCitation,
}: MessageItemProps) {
  // Saved answers from before the server filter may contain echoed
  // internal delimiters; never render or copy them.
  const content = useMemo(
    () => (msg.role === 'assistant' ? stripInternalRagMarkup(msg.content || '') : msg.content),
    [msg.role, msg.content]
  );
  const citedNumbers = useMemo(
    () => (msg.role === 'assistant' ? extractCitationNumbers(content || '') : []),
    [msg.role, content]
  );
  // Citations shown in the consolidated Sources section: the ones the
  // answer actually references, or every retrieved source once the
  // answer is complete (authoritative retrieval metadata, never
  // invented). The server fallback line "Sources: [1]" is presentation
  // only and is not shown as plain text.
  const visibleCitations = useMemo(() => {
    if (msg.role !== 'assistant' || !msg.citations?.length || !content) return [];
    return msg.citations.filter((chunk) =>
      citedNumbers.length ? citedNumbers.includes(chunk.citation) : !generating
    );
  }, [msg.role, msg.citations, content, citedNumbers, generating]);
  const displayContent = useMemo(() => {
    if (!content || !msg.citations?.length) return content;
    return content.replace(/\n+\s*Sources:\s*(?:\[\d+\]\s*)+$/, '').trimEnd();
  }, [content, msg.citations]);
  // Turn valid inline [n] references into clickable citation links,
  // leaving code spans and fenced blocks untouched so legitimate
  // markup in answers is preserved.
  const linkedContent = useMemo(() => {
    if (!displayContent || !visibleCitations.length) return displayContent;
    const valid = new Set(visibleCitations.map((c) => c.citation));
    return displayContent
      .split(/(```[\s\S]*?```|`[^`\n]*`)/g)
      .map((segment, i) =>
        i % 2 === 1
          ? segment
          : segment.replace(/\[(\d+)\](?!\()/g, (match, n) =>
              valid.has(Number(n)) ? `[[${n}]](#docchat-citation-${n})` : match
            )
      )
      .join('');
  }, [displayContent, visibleCitations]);
  const markdownComponents = useMemo<Components>(
    () => ({
      ...safeMarkdownComponents,
      a: ({ href, children }) => {
        const citationMatch = /^#docchat-citation-(\d+)$/.exec(href || '');
        if (citationMatch) {
          const chunk = visibleCitations.find(
            (c) => c.citation === Number(citationMatch[1])
          );
          if (chunk) {
            return (
              <button
                type="button"
                className="inline-citation-ref"
                aria-label={`Open source ${formatCitationSource(chunk)} in document viewer`}
                onClick={() => onOpenCitation?.(chunk)}
              >
                {children}
              </button>
            );
          }
        }
        const SafeAnchor = safeMarkdownComponents.a;
        return typeof SafeAnchor === 'function'
          ? <SafeAnchor href={href}>{children}</SafeAnchor>
          : <span>{children}</span>;
      },
    }),
    [visibleCitations, onOpenCitation]
  );
  const citedDocs = useMemo(
    () =>
      new Set(
        (msg.citations || [])
          .map((c) => c.documentId ?? c.fileId ?? c.file_id ?? c.fileName ?? c.file_name)
          .filter(Boolean)
      ),
    [msg.citations]
  );
  const [localCopied, setLocalCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(copyTimerRef.current), []);
  const isCopied = copied || localCopied;
  const handleCopy = async () => {
    const result = await onCopy?.(content || '', msg.id || '');
    if (result === false) return;
    setLocalCopied(true);
    clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setLocalCopied(false), 2000);
  };
  const pending = msg.role === 'assistant' && generating && !content;
  const showActions = msg.role === 'assistant' && Boolean(content);
  const actionsReserved = msg.role === 'assistant' && (showActions || generating);

  return (
    <div
      className={`chat-message ${msg.role}`}
      data-message-id={msg.id || undefined}
      data-message-anchor={isLatestUser ? 'latest-user' : undefined}
    >
      <div className="message-text">
        {msg.role === 'assistant' && pending && (
          <div className="retrieval-status retrieval-pending" role="status">
            <span className="status-spinner" aria-hidden="true" />
            <span>
              {msg.retrieval
                ? citedDocs.size > 0
                  ? `Analysed ${citedDocs.size} document${citedDocs.size === 1 ? '' : 's'}`
                  : 'Preparing your answer'
                : 'Waiting for response'}
            </span>
            <span className="typing-dots" aria-hidden="true">
              <span /><span /><span />
            </span>
          </div>
        )}
        {msg.role === 'assistant' && !pending && citedDocs.size > 0 && (
          <details className="retrieval-status">
            <summary>
              <span className="status-check" aria-hidden="true">✓</span>{' '}
              Analysed {citedDocs.size} document{citedDocs.size === 1 ? '' : 's'}{' '}
              <span aria-hidden="true">›</span>
            </summary>
            <p>
              Answer grounded in {(msg.citations || []).length} cited section
              {(msg.citations || []).length === 1 ? '' : 's'} from the selected documents.
            </p>
          </details>
        )}
        {msg.role === 'assistant' ? (
          content ? (
            <div className={generating ? 'streaming-markdown' : undefined}>
              <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
                {linkedContent}
              </ReactMarkdown>
            </div>
          ) : null
        ) : (
          msg.content
        )}
        {visibleCitations.length > 0 && (
          <details className="sources-section">
            <summary>
              Sources ({visibleCitations.length}){' '}
              <span aria-hidden="true">›</span>
            </summary>
            <div className="citation-list" aria-label="Sources">
              {visibleCitations.map((chunk) => (
                <Chip
                  key={chunk.citation}
                  className="citation-chip"
                  onClick={() => onOpenCitation?.(chunk)}
                  aria-label={`Open source ${formatCitationSource(chunk)} in document viewer`}
                >
                  <span className="citation-chip-number">[{chunk.citation}]</span>
                  {chunk.fileName || chunk.file_name || 'Document'}
                  {(chunk.pageNumber ?? chunk.page_number)
                    ? ` · Page ${chunk.pageNumber ?? chunk.page_number}`
                    : ` · Section ${(chunk.chunkIndex ?? chunk.chunk_index ?? 0) + 1}`}
                  <span aria-hidden="true">↗</span>
                </Chip>
              ))}
            </div>
          </details>
        )}
        {actionsReserved && (
          <div
            className={`message-actions${showActions && !generating ? '' : ' message-actions-reserved'}`}
            aria-hidden={showActions && !generating ? undefined : true}
          >
            {showActions && !generating ? (
              <>
                <button
                  type="button"
                  className={isCopied ? 'copied copy-feedback-btn' : 'copy-feedback-btn'}
                  aria-label={isCopied ? 'Copied' : 'Copy answer'}
                  title={isCopied ? undefined : 'Copy'}
                  data-tooltip={isCopied ? 'Copied' : undefined}
                  onClick={handleCopy}
                >
                  {isCopied ? <CheckIcon /> : <CopyIcon />}
                </button>
                {isLatest && (
                  <button
                    type="button"
                    aria-label="Regenerate answer"
                    title="Regenerate"
                    onClick={onRegenerate}
                  >
                    <RefreshIcon />
                  </button>
                )}
              </>
            ) : (
              <span className="message-actions-placeholder" />
            )}
          </div>
        )}
      </div>
    </div>
  );
});

export interface MessageListProps {
  messages: ListMessage[];
  conversationStatus?: LoadStatus;
  existingConversation?: boolean;
  onRetryConversation?: () => void;
  promptsDisabled?: boolean;
  loading: boolean;
  copiedId?: string | null;
  copiedIndex?: number;
  onSendPrompt: (prompt: string) => void;
  onCopy?: (content: string, messageId: string) => Promise<boolean> | boolean;
  onRegenerate?: () => void;
  onOpenCitation?: (citation: MessageCitation) => void;
}

function MessageList({
  messages,
  conversationStatus = 'ready',
  existingConversation = false,
  onRetryConversation,
  promptsDisabled = false,
  loading,
  copiedId,
  copiedIndex,
  onSendPrompt,
  onCopy,
  onRegenerate,
  onOpenCitation,
}: MessageListProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const spacerRef = useRef<HTMLDivElement>(null);
  const previousRef = useRef<{ ids: string[]; lastUserId: string | null; lastLength: number }>({ ids: [], lastUserId: null, lastLength: 0 });
  // anchored: latest question pinned near the top, answer grows below.
  // following: reader is at the bottom, keep the tail visible.
  // detached: reader scrolled away manually, never force them back.
  const modeRef = useRef<'following' | 'anchored' | 'detached'>('following');
  const manualScrollRef = useRef(0);
  const reserveRef = useRef(0);
  const reserveBaseRef = useRef(0);
  const [showLatest, setShowLatest] = useState(false);

  const latestUserIndex = useMemo(
    () => messages.map((m) => m.role).lastIndexOf('user'),
    [messages]
  );
  const last = messages[messages.length - 1];
  const generatingId =
    loading && last?.role === 'assistant' ? messageKey(last, messages.length - 1) : null;

  const getScroller = useCallback(() => {
    const list = listRef.current;
    return list?.closest<HTMLElement>('.chat-messages-area') || list?.parentElement || null;
  }, []);

  const distanceToBottom = useCallback((scroller: HTMLElement | null) => {
    if (!scroller) return 0;
    return scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
  }, []);

  // Visible-message anchor: opening/closing/resizing the source
  // viewer changes the conversation width, so text rewraps and the
  // same numeric scrollTop points at different content (native
  // overflow anchoring is disabled for streaming control). Record
  // the first visible message and its offset from the viewport top
  // on scroll, then restore that offset after width changes and
  // Sources expansion instead of jumping.
  const visibleAnchorRef = useRef<{ element: Element; offset: number } | null>(null);
  const captureVisibleAnchor = useCallback(() => {
    const scroller = getScroller();
    const list = listRef.current;
    if (!scroller || !list) return;
    const scrollerTop = scroller.getBoundingClientRect().top;
    const elements = list.querySelectorAll('.chat-message');
    for (const element of elements) {
      const rect = element.getBoundingClientRect();
      if (rect.bottom > scrollerTop + 1) {
        visibleAnchorRef.current = { element, offset: rect.top - scrollerTop };
        return;
      }
    }
    visibleAnchorRef.current = null;
  }, [getScroller]);

  const restoreVisibleAnchor = useCallback(() => {
    const scroller = getScroller();
    const anchor = visibleAnchorRef.current;
    if (!scroller || !anchor?.element?.isConnected) return;
    const scrollerTop = scroller.getBoundingClientRect().top;
    const delta =
      anchor.element.getBoundingClientRect().top - scrollerTop - anchor.offset;
    if (Math.abs(delta) > 0.5) scroller.scrollTop += delta;
  }, [getScroller]);

  const scrollToLatest = useCallback(() => {
    const scroller = getScroller();
    if (!scroller) return;
    modeRef.current = 'following';
    setShowLatest(false);
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    scroller.scrollTo?.({
      top: scroller.scrollHeight,
      behavior: reduced ? 'auto' : 'smooth',
    });
  }, [getScroller]);

  // Manual scrolling detaches; reaching the bottom re-attaches.
  // Programmatic scrolls never carry a recent wheel/touch/key gesture,
  // so they cannot detach the reader by accident.
  useEffect(() => {
    const scroller = getScroller();
    if (!scroller || messages.length === 0) return undefined;
    const markManual = () => {
      manualScrollRef.current = Date.now();
    };
    const onKey = (event: KeyboardEvent) => {
      if (['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown', ' '].includes(event.key)) {
        markManual();
      }
    };
    const onScroll = () => {
      captureVisibleAnchor();
      const distance = distanceToBottom(scroller);
      if (distance <= BOTTOM_THRESHOLD) {
        if (modeRef.current === 'detached') modeRef.current = 'following';
        setShowLatest(false);
      } else if (Date.now() - manualScrollRef.current < 400) {
        modeRef.current = 'detached';
        setShowLatest(true);
      }
    };
    scroller.addEventListener('wheel', markManual, { passive: true });
    scroller.addEventListener('touchmove', markManual, { passive: true });
    scroller.addEventListener('pointerdown', markManual, { passive: true });
    scroller.addEventListener('keydown', onKey);
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      scroller.removeEventListener('wheel', markManual);
      scroller.removeEventListener('touchmove', markManual);
      scroller.removeEventListener('pointerdown', markManual);
      scroller.removeEventListener('keydown', onKey);
      scroller.removeEventListener('scroll', onScroll);
    };
  }, [getScroller, distanceToBottom, captureVisibleAnchor, messages.length]);

  // Width changes (source viewer open/close/switch/resize, window
  // resize) rewrap the conversation; restore the visible anchor
  // instead of keeping a now-meaningless numeric scrollTop. A
  // reader following the tail stays at the tail. Expanding a
  // Sources section above the anchor shifts it the same way.
  useEffect(() => {
    const scroller = getScroller();
    const list = listRef.current;
    if (!scroller || !list || messages.length === 0) return undefined;
    captureVisibleAnchor();
    let lastWidth = scroller.clientWidth;
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        const width = scroller.clientWidth;
        if (width === lastWidth) return;
        lastWidth = width;
        if (modeRef.current === 'following') {
          scroller.scrollTop = scroller.scrollHeight;
          captureVisibleAnchor();
        } else {
          restoreVisibleAnchor();
        }
      });
      observer.observe(scroller);
    }
    const onToggle = () => {
      requestAnimationFrame(() => restoreVisibleAnchor());
    };
    list.addEventListener('toggle', onToggle, true);
    return () => {
      observer?.disconnect();
      list.removeEventListener('toggle', onToggle, true);
    };
  }, [
    getScroller,
    captureVisibleAnchor,
    restoreVisibleAnchor,
    messages.length,
  ]);

  useLayoutEffect(() => {
    const list = listRef.current;
    const scroller = getScroller();
    const previous = previousRef.current;
    const ids = messages.map(messageKey);
    const latestUser = latestUserIndex >= 0 ? messages[latestUserIndex] : null;
    const latestUserId = latestUser ? messageKey(latestUser, latestUserIndex) : null;

    if (list && scroller && messages.length) {
      const isExtension =
        previous.ids.length > 0 &&
        previous.ids.every((id, index) => ids[index] === id);
      const submitted =
        latestUserId !== null &&
        latestUserId !== previous.lastUserId &&
        (previous.ids.length === 0 || isExtension) &&
        (loading || last?.status === 'pending' || last?.status === 'streaming');
      const switchedConversation =
        !submitted &&
        latestUserId !== previous.lastUserId &&
        (previous.ids.length === 0 || !isExtension);
      const regenerated =
        !submitted &&
        !switchedConversation &&
        loading &&
        last?.role === 'assistant' &&
        previous.ids.length > 0 &&
        ids.length <= previous.ids.length &&
        ids[ids.length - 1] !== previous.ids[previous.ids.length - 1] &&
        (last.content?.length || 0) === 0;

      if (switchedConversation) {
        // Opening another chat lands at its latest message, instantly.
        modeRef.current = 'following';
        reserveRef.current = 0;
        reserveBaseRef.current = 0;
        if (spacerRef.current) spacerRef.current.style.minHeight = '24px';
        setShowLatest(false);
        scroller.scrollTop = scroller.scrollHeight;
        visibleAnchorRef.current = null;
        captureVisibleAnchor();
      } else if (submitted || regenerated) {
        // One smooth anchor per submission, never per token. The
        // reserved space below lets the question reach the top and
        // is handed back as the answer grows, so nothing jumps when
        // generation completes.
        modeRef.current = 'anchored';
        setShowLatest(false);
        const anchor = list.querySelector<HTMLElement>('[data-message-anchor="latest-user"]');
        if (anchor && scroller.clientHeight) {
          const target =
            scroller.scrollTop +
            anchor.getBoundingClientRect().top -
            scroller.getBoundingClientRect().top -
            ANCHOR_OFFSET;
          // Reserve exactly enough space below for the anchor target
          // to be reachable. The previous estimate fell short, so the
          // scroll stopped early and the previous answer's action row
          // was left isolated at the top of the viewport.
          const spacer = spacerRef.current;
          const currentSpacer = spacer?.offsetHeight || 24;
          const deficit = target + scroller.clientHeight - scroller.scrollHeight;
          reserveRef.current = Math.max(24, currentSpacer + deficit);
          reserveBaseRef.current = anchor.nextElementSibling instanceof HTMLElement ? anchor.nextElementSibling.offsetHeight : 0;
          if (spacer) {
            spacer.style.minHeight = `${reserveRef.current}px`;
          }
          const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
          if (typeof scroller.scrollTo === 'function') {
            scroller.scrollTo({
              top: Math.max(0, target),
              behavior: reduced ? 'auto' : 'smooth',
            });
          } else {
            anchor.scrollIntoView?.({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
          }
        } else {
          anchor?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
        }
      } else if (modeRef.current !== 'detached') {
        // Streaming or completion: hand reserved space back as the
        // answer grows, then keep the tail visible with instant,
        // minimal adjustments only once it passes the viewport.
        const assistantEl = list.querySelector<HTMLElement>(
          `[data-message-id="${typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(last?.id || '') : last?.id || ''}"]`
        );
        if (spacerRef.current && reserveRef.current > 0 && assistantEl) {
          // Hand back only the growth since submission, so total
          // height stays constant and nothing jumps on completion.
          const grown = Math.max(0, assistantEl.offsetHeight - reserveBaseRef.current);
          const remaining = Math.max(24, reserveRef.current - grown);
          spacerRef.current.style.minHeight = `${remaining}px`;
        }
        const distance = distanceToBottom(scroller);
        if (modeRef.current === 'following') {
          if (distance > 0) scroller.scrollTop = scroller.scrollHeight;
        } else if (modeRef.current === 'anchored' && assistantEl) {
          const bottom =
            assistantEl.getBoundingClientRect().bottom -
            scroller.getBoundingClientRect().bottom;
          if (bottom > -ANCHOR_OFFSET) {
            scroller.scrollTop += bottom + ANCHOR_OFFSET;
            if (distanceToBottom(scroller) <= BOTTOM_THRESHOLD) {
              modeRef.current = 'following';
            }
          }
        }
      }
    }

    previousRef.current = {
      ids,
      lastUserId: latestUserId,
      lastLength: last?.content?.length || 0,
    };
  }, [messages, loading, latestUserIndex, last, getScroller, distanceToBottom, captureVisibleAnchor]);

  if (conversationStatus === 'loading') {
    return <div className="messages-list reload-messages" role="status" aria-label="Loading conversation messages">
      <span className="reload-placeholder reload-user" />
      <span className="reload-placeholder reload-line" />
      <span className="reload-placeholder reload-line" />
      <span className="reload-placeholder reload-line short" />
    </div>;
  }
  if (conversationStatus === 'error') {
    return <div className="messages-list reload-error" role="alert">
      <p>Could not load this conversation. It may be unavailable or you may not have access.</p>
      <button type="button" className="sample-prompt-btn" onClick={onRetryConversation}>Retry conversation</button>
    </div>;
  }
  if (messages.length === 0 && existingConversation) {
    return <div className="messages-list reload-error"><p>No messages in this conversation yet.</p></div>;
  }
  if (messages.length === 0) {
    return (
      <div className="chat-empty-state">
        <div className="welcome-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
            <path d="M14 3v5h5M9 13h6M9 17h4" />
          </svg>
        </div>
        <h1>Ready when you are.</h1>
        <p className="empty-hint">
          Ask questions about your documents and get answers with cited sources.
        </p>
        <label htmlFor="composer-attach-input" className="chat-upload-prompt">
          <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 16V4m0 0 4 4m-4-4L8 8" /><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
          </svg>
          Upload a document
        </label>
        <div className="sample-prompts" aria-label="Suggested prompts">
          {SAMPLE_PROMPTS.map((prompt, index) => (
            <button
              key={prompt}
              type="button"
              className="sample-prompt-btn suggestion-card"
              onClick={() => onSendPrompt(prompt)}
              disabled={loading || promptsDisabled}
            >
              <span className="suggestion-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  {PROMPT_ICONS[index]}
                </svg>
              </span>
              <span className="suggestion-label">{prompt}</span>
              <svg className="suggestion-arrow" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M7 17 17 7M9 7h8v8" />
              </svg>
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="messages-list message-scroller reload-content" ref={listRef}>
      {messages.map((msg, idx) => {
        const key = messageKey(msg, idx);
        const isLatest = idx === messages.length - 1;
        return (
          <MessageItem
            key={key}
            msg={msg}
            isLatest={isLatest}
            isLatestUser={idx === latestUserIndex}
            generating={key === generatingId}
            copied={copiedId ? copiedId === msg.id : copiedIndex === idx}
            onCopy={onCopy}
            onRegenerate={isLatest ? onRegenerate : undefined}
            onOpenCitation={onOpenCitation}
          />
        );
      })}
      <div className="message-scroller-spacer" ref={spacerRef} aria-hidden="true" />
      {showLatest && (
        <div className="scroll-to-latest-wrap">
          <button
            type="button"
            className="scroll-to-latest"
            aria-label="Scroll to latest message"
            onClick={scrollToLatest}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 5v14m0 0 6-6m-6 6-6-6" />
            </svg>
          </button>
        </div>
      )}
    </div>
  );
}

export default MessageList;
