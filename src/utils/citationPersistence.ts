// Citations are stored alongside saved assistant messages so source
// chips survive reloads. Only the fields the UI needs are persisted,
// with hard caps so a long answer cannot bloat the free-tier database.
import { stripInternalRagMarkup } from '../../shared/rag.mjs';
import type { ChatMessage, Citation, MessageRole } from '../types/domain';

/** Untrusted citation input as stored or received; sanitised below. */
export interface CitationInput {
  citation?: unknown;
  documentId?: unknown;
  fileId?: unknown;
  file_id?: unknown;
  fileName?: unknown;
  file_name?: unknown;
  chunkIndex?: unknown;
  chunk_index?: unknown;
  pageNumber?: unknown;
  page_number?: unknown;
  content?: unknown;
  truncated?: unknown;
  similarity?: unknown;
}

export interface MessageRow {
  chat_id: string;
  role: MessageRole;
  content: string;
  citations: Citation[];
  sequence: number;
}

export interface SaveMessagePayload {
  role: MessageRole;
  content: string;
  citations: Citation[];
}

export const MAX_PERSISTED_CITATIONS = 8;
export const MAX_CITATION_CHARS = 2000;

function capExcerpt(content: string): { content: string; truncated: boolean } {
  if (content.length <= MAX_CITATION_CHARS) return { content, truncated: false };
  // Cut at a sentence or word boundary instead of mid-word, and flag
  // the excerpt as partial so the viewer can say so honestly.
  const window = content.slice(0, MAX_CITATION_CHARS);
  const sentenceCut = Math.max(
    window.lastIndexOf('. '),
    window.lastIndexOf('? '),
    window.lastIndexOf('! '),
    window.lastIndexOf('\n')
  );
  const cut = sentenceCut > MAX_CITATION_CHARS * 0.6
    ? sentenceCut + 1
    : window.lastIndexOf(' ');
  return {
    content: window.slice(0, cut > 0 ? cut : MAX_CITATION_CHARS).trim(),
    truncated: true,
  };
}

function isCitationInput(value: unknown): value is CitationInput & { content: string } {
  if (!value || typeof value !== 'object') return false;
  const content = (value as CitationInput).content;
  return typeof content === 'string' && content.trim().length > 0;
}

function integerOr(value: unknown, fallback: number): number {
  return Number.isInteger(value) ? (value as number) : fallback;
}

export function sanitizeCitations(citations: unknown): Citation[] {
  if (!Array.isArray(citations)) return [];
  return citations
    .filter(isCitationInput)
    .slice(0, MAX_PERSISTED_CITATIONS)
    .map((c, i) => {
      const documentId = c.documentId ?? c.fileId ?? c.file_id ?? null;
      const pageNumber = c.pageNumber ?? c.page_number;
      const capped = capExcerpt(c.content);
      return {
        citation: integerOr(c.citation, i + 1),
        documentId: typeof documentId === 'string' ? documentId : null,
        fileName: String(c.fileName || c.file_name || 'Document').slice(0, 200),
        chunkIndex: integerOr(c.chunkIndex ?? c.chunk_index, 0),
        ...(Number.isInteger(pageNumber) ? { pageNumber: pageNumber as number } : {}),
        content: capped.content,
        ...(capped.truncated || c.truncated ? { truncated: true } : {}),
        similarity:
          typeof c.similarity === 'number' && Number.isFinite(c.similarity)
            ? Math.max(-1, Math.min(1, c.similarity))
            : null,
      };
    });
}

export function messageToRow(chatId: string, msg: ChatMessage, sequence = 0): MessageRow {
  return {
    chat_id: chatId,
    role: msg.role,
    content: msg.role === 'assistant' ? stripInternalRagMarkup(msg.content || '') : msg.content,
    citations: msg.role === 'assistant' ? sanitizeCitations(msg.citations) : [],
    sequence,
  };
}

/** Rows for an atomic replace_chat_messages save, in send order. */
export function messagesToSavePayload(messages: ChatMessage[]): SaveMessagePayload[] {
  return messages
    .filter((msg) => msg.content?.trim())
    .map((msg) => ({
      role: msg.role,
      content: msg.role === 'assistant' ? stripInternalRagMarkup(msg.content || '') : msg.content,
      citations: msg.role === 'assistant' ? sanitizeCitations(msg.citations) : [],
    }));
}

export interface StoredMessageRow {
  role: MessageRole;
  content: string;
  citations?: unknown;
}

export function rowToMessage(row: StoredMessageRow): ChatMessage {
  return {
    role: row.role,
    content: row.role === 'assistant' ? stripInternalRagMarkup(row.content || '') : row.content,
    citations: sanitizeCitations(row.citations),
  };
}

// True when an insert failed only because the citations column does not
// exist yet (migration not run), so callers can retry without it.
export function isMissingCitationsColumn(
  error: { message?: unknown; details?: unknown } | null | undefined
): boolean {
  const text = `${error?.message || ''} ${error?.details || ''}`;
  return /citations/i.test(text) && /(column|schema cache|does not exist)/i.test(text);
}
