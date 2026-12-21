// Citations are stored alongside saved assistant messages so source
// chips survive reloads. Only the fields the UI needs are persisted,
// with hard caps so a long answer cannot bloat the free-tier database.
import { stripInternalRagMarkup } from '../../shared/rag.mjs';

export const MAX_PERSISTED_CITATIONS = 8;
export const MAX_CITATION_CHARS = 2000;

function capExcerpt(content) {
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

export function sanitizeCitations(citations) {
  if (!Array.isArray(citations)) return [];
  return citations
    .filter((c) => c && typeof c.content === 'string' && c.content.trim())
    .slice(0, MAX_PERSISTED_CITATIONS)
    .map((c, i) => ({
      citation: Number.isInteger(c.citation) ? c.citation : i + 1,
      documentId: c.documentId ?? c.fileId ?? c.file_id ?? null,
      fileName: String(c.fileName || c.file_name || 'Document').slice(0, 200),
      chunkIndex: Number.isInteger(c.chunkIndex ?? c.chunk_index)
        ? (c.chunkIndex ?? c.chunk_index)
        : 0,
      ...(Number.isInteger(c.pageNumber ?? c.page_number) ? { pageNumber: c.pageNumber ?? c.page_number } : {}),
      ...(() => {
        const capped = capExcerpt(c.content);
        return {
          content: capped.content,
          ...(capped.truncated || c.truncated ? { truncated: true } : {}),
        };
      })(),
      similarity:
        typeof c.similarity === 'number' && Number.isFinite(c.similarity)
          ? Math.max(-1, Math.min(1, c.similarity))
          : null,
    }));
}

export function messageToRow(chatId, msg, sequence = 0) {
  return {
    chat_id: chatId,
    role: msg.role,
    content: msg.role === 'assistant' ? stripInternalRagMarkup(msg.content || '') : msg.content,
    citations: msg.role === 'assistant' ? sanitizeCitations(msg.citations) : [],
    sequence,
  };
}

/** Rows for an atomic replace_chat_messages save, in send order. */
export function messagesToSavePayload(messages) {
  return messages
    .filter((msg) => msg.content?.trim())
    .map((msg) => ({
      role: msg.role,
      content: msg.role === 'assistant' ? stripInternalRagMarkup(msg.content || '') : msg.content,
      citations: msg.role === 'assistant' ? sanitizeCitations(msg.citations) : [],
    }));
}

export function rowToMessage(row) {
  return {
    role: row.role,
    content: row.role === 'assistant' ? stripInternalRagMarkup(row.content || '') : row.content,
    citations: sanitizeCitations(row.citations),
  };
}

// True when an insert failed only because the citations column does not
// exist yet (migration not run), so callers can retry without it.
export function isMissingCitationsColumn(error) {
  const text = `${error?.message || ''} ${error?.details || ''}`;
  return /citations/i.test(text) && /(column|schema cache|does not exist)/i.test(text);
}
