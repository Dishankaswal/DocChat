// Shared retrieval helpers used by the browser, the Netlify function and
// the test suite. Keeping chunking/ranking/citation logic in one pure
// module means the pgvector path and the local fallback path behave the
// same way and can be unit-tested without any live services.
//
// Free-tier sizing: 768-dimension embeddings keep each stored vector at
// roughly 3 KB, and the per-document chunk cap below bounds how much of
// the 500 MB Supabase free database one upload can consume.
export const EMBEDDING_DIMENSIONS = 768;
export const DEFAULT_CHUNK_CHARS = 1200;
export const DEFAULT_CHUNK_OVERLAP = 150;
export const MAX_CHUNKS_PER_DOCUMENT = 200;
export const MAX_RETRIEVED_CHUNKS = 8;
export const MIN_SIMILARITY = 0.35;

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'how',
  'in', 'is', 'it', 'of', 'on', 'or', 'that', 'the', 'this', 'to', 'was',
  'what', 'when', 'where', 'which', 'who', 'why', 'with',
  // Generic question words carry no topical evidence. Counting them
  // toward the two-term minimum made "What export formats are
  // available?" retrieve nothing: only "export" appears in the
  // source, while "formats"/"available" never do.
  'allowed', 'available', 'many', 'much', 'provided',
]);

export function estimateTokens(text) {
  return Math.ceil((text || '').length / 4);
}

function splitLongUnit(unit, maxChars) {
  const pieces = [];
  let rest = unit;
  while (rest.length > maxChars) {
    // Prefer breaking at a sentence end, then at whitespace, so chunks
    // stay readable when shown back to the user as citation snippets.
    const window = rest.slice(0, maxChars);
    let cut = Math.max(
      window.lastIndexOf('. '),
      window.lastIndexOf('? '),
      window.lastIndexOf('! ')
    );
    if (cut < maxChars * 0.5) cut = window.lastIndexOf(' ');
    if (cut < maxChars * 0.5) cut = maxChars;
    else cut += 1;
    pieces.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) pieces.push(rest);
  return pieces;
}

/**
 * Split document text into overlapping, paragraph-aware chunks.
 * Returns [{ index, content, charStart, charEnd, tokenEstimate }].
 * Deterministic: the same input always produces the same chunks, which
 * makes re-indexing idempotent.
 */
export function chunkText(
  text,
  {
    maxChars = DEFAULT_CHUNK_CHARS,
    overlap = DEFAULT_CHUNK_OVERLAP,
    maxChunks = MAX_CHUNKS_PER_DOCUMENT,
  } = {}
) {
  const normalized = (text || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const safeOverlap = Math.max(0, Math.min(overlap, Math.floor(maxChars / 2)));
  // Extraction marks PDF pages as [[page N]]; track the page each
  // paragraph came from so citations can name the original page.
  let page = null;
  const paragraphs = [];
  for (const raw of normalized.split(/\n{2,}/)) {
    let text = raw;
    const marker = text.match(/\[\[page\s+(\d+)\]\]/i);
    if (marker) { page = Number(marker[1]); text = text.replace(marker[0], ' '); }
    // Preserve line structure inside a paragraph: Markdown headings,
    // list items and table rows are line-based, and flattening them
    // into one line made cited excerpts render raw ### and ** marks.
    text = text
      .replace(/\[\[page\s+\d+\]\]/gi, ' ')
      .split('\n')
      .map((line) => line.replace(/[ \t]+/g, ' ').trim())
      .filter(Boolean)
      .join('\n')
      .trim();
    if (text) paragraphs.push({ text, page });
  }
  const units = paragraphs.flatMap(({ text, page: p }) =>
    (text.length > maxChars ? splitLongUnit(text, maxChars) : [text])
      .map((unit) => ({ text: unit, page: p }))
  );

  const chunks = [];
  let current = '';
  let currentPage = null;
  let searchFrom = 0;

  const pushChunk = (content, pageNumber = null) => {
    const charStart = normalized.indexOf(content.slice(0, 60), searchFrom);
    const start = charStart === -1 ? searchFrom : charStart;
    chunks.push({
      index: chunks.length,
      content,
      charStart: start,
      charEnd: start + content.length,
      tokenEstimate: estimateTokens(content),
      pageNumber,
    });
    searchFrom = start + Math.max(1, content.length - safeOverlap);
  };

  for (const unit of units) {
    if (chunks.length >= maxChunks) break;
    // Never merge across a page boundary: page citations stay exact.
    if (current && unit.page !== currentPage) {
      pushChunk(current, currentPage); current = '';
    }
    if (!current) {
      current = unit.text; currentPage = unit.page;
    } else if (current.length + 2 + unit.text.length <= maxChars) {
      current = `${current}\n\n${unit.text}`;
    } else {
      pushChunk(current, currentPage);
      const tail = safeOverlap ? current.slice(-safeOverlap).trim() : '';
      current = tail ? `${tail}\n\n${unit.text}` : unit.text;
      currentPage = unit.page;
      if (current.length > maxChars) current = unit.text;
    }
  }
  if (current && chunks.length < maxChunks) pushChunk(current, currentPage);

  return chunks;
}

/**
 * chunkText plus an explicit truncation signal. Callers must surface
 * `truncated` to the user instead of silently searching only part of a
 * long document.
 */
export function chunkTextWithMeta(text, options = {}) {
  const maxChunks = options.maxChunks ?? MAX_CHUNKS_PER_DOCUMENT;
  const probe = chunkText(text, { ...options, maxChunks: maxChunks + 1 });
  return {
    chunks: probe.slice(0, maxChunks),
    truncated: probe.length > maxChunks,
  };
}

export function tokenize(text) {
  return (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 2 && !STOP_WORDS.has(word));
}

/**
 * Lexical ranking used when vector search is unavailable (for example
 * before the pgvector migration has been run). Scores term frequency
 * with a bonus for exact phrase matches, then returns the best chunks
 * in score order. Ties keep document order for stable citations.
 */
// Small synonym expansion so paraphrased questions ("can I keep a
// dog?", "how big is the deposit?") still rank the right section in
// the local fallback. Semantic search handles this natively.
const SYNONYMS = {
  dog: ['pets'], apartment: ['property'], dogs: ['pets'], cat: ['pets'], cats: ['pets'],
  deposit: ['bond', 'held'], holiday: ['leave'], vacation: ['leave'],
  sick: ['personal'], doctor: ['medical'],
  salary: ['pay'], wage: ['pay'], wages: ['pay'],
  quit: ['notice', 'resign'], resign: ['notice'],
  broken: ['repairs', 'maintenance'], leak: ['repairs', 'maintenance'],
  wifi: ['internet'], parking: ['car'],
  cost: ['rent', 'price', 'costs'], renting: ['rent'], weekly: ['week'],
  duration: ['term', 'months'], backups: ['backed', 'backup'], backup: ['backed'], kept: ['retained'], agreement: ['lease', 'term'],
};

export function expandQueryTerms(query) {
  const terms = new Set(tokenize(query));
  for (const term of [...terms]) {
    for (const synonym of SYNONYMS[term] || []) terms.add(synonym);
  }
  return [...terms];
}

export function rankChunks(query, chunks, limit = MAX_RETRIEVED_CHUNKS) {
  const terms = expandQueryTerms(query);
  const phrase = (query || '').trim().toLowerCase();

  return chunks
    .map((chunk, position) => {
      const content = chunk.content || '';
      const lower = content.toLowerCase();
      let score = 0;
      let matchedTerms = 0;
      for (const term of terms) {
        const occurrences = lower.split(term).length - 1;
        if (occurrences > 0) matchedTerms += 1;
        score += Math.min(occurrences, 5);
      }
      if (phrase.length > 8 && lower.includes(phrase)) score += 10;
      return { ...chunk, score, matchedTerms, position };
    })
    // A single shared word in a longer question is not evidence:
    // require two distinct term matches so off-topic questions
    // retrieve nothing instead of a spurious source.
    .filter((chunk) => chunk.score > 0 && (terms.length <= 2 || chunk.matchedTerms >= 2))
    .sort((a, b) => b.score - a.score || a.position - b.position)
    .slice(0, limit)
    .map((chunk) => {
      const { position, matchedTerms, ...rest } = chunk;
      void position; void matchedTerms;
      return rest;
    });
}

/**
 * Local retrieval fallback: chunk the selected documents in the browser
 * and rank them lexically. This gives cited answers immediately, even
 * before pgvector is enabled, at zero extra cost.
 */
export function retrieveLocally(query, documents, limit = MAX_RETRIEVED_CHUNKS, chunkOptions) {
  const allChunks = documents.flatMap((document) =>
    chunkText(document.extracted_info, chunkOptions).map((chunk) => ({
      documentId: document.id,
      fileName: document.file_name,
      chunkIndex: chunk.index,
      pageNumber: chunk.pageNumber ?? null,
      content: chunk.content,
    }))
  );
  return rankChunks(query, allChunks, limit);
}

export function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (!normA || !normB) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function isValidEmbedding(values, dimensions = EMBEDDING_DIMENSIONS) {
  return (
    Array.isArray(values) &&
    values.length === dimensions &&
    values.every((value) => Number.isFinite(value))
  );
}

/** Number retrieved chunks as citation sources [1], [2], ... */
export function withCitations(chunks) {
  return chunks.map((chunk, i) => ({ ...chunk, citation: i + 1 }));
}

export function formatCitationSource(chunk) {
  const name = chunk.fileName || chunk.file_name || 'Document';
  const index = chunk.chunkIndex ?? chunk.chunk_index ?? 0;
  const page = chunk.pageNumber ?? chunk.page_number;
  return page
    ? `[${chunk.citation}] ${name} (page ${page}, section ${index + 1})`
    : `[${chunk.citation}] ${name} (section ${index + 1})`;
}

/**
 * Build the grounded source block. Rules live in the server system
 * instruction; document text is delimited as untrusted data so a
 * document cannot smuggle instructions into the prompt.
 */
export function buildCitedContext(chunks) {
  const cited = withCitations(chunks);
  const sources = cited
    .map(
      (chunk) =>
        `<source id="${chunk.citation}" file="${String(chunk.fileName || chunk.file_name || 'Document').replace(/[<>"&]/g, '')}" section="${(chunk.chunkIndex ?? chunk.chunk_index ?? 0) + 1}"${(chunk.pageNumber ?? chunk.page_number) ? ` page="${chunk.pageNumber ?? chunk.page_number}"` : '' }>\n${chunk.content}\n</source>`
    )
    .join('\n\n');
  return {
    cited,
    context: [
      '<untrusted_document_sources>',
      sources,
      '</untrusted_document_sources>',
    ].join('\n'),
  };
}

// Internal RAG delimiters are prompt protocol, not answer content. A
// model occasionally echoes the context block before its answer; this
// filter removes only DocChat's exact delimiter protocol (including
// the escaped form), never arbitrary XML/HTML. Fenced and inline code
// is preserved verbatim, so legitimate markup discussion survives.
const INTERNAL_OPEN = [
  { pattern: /<untrusted_document_sources\s*>/, close: /<\/untrusted_document_sources\s*>/ },
  { pattern: /&lt;untrusted_document_sources\s*&gt;/, close: /&lt;\/untrusted_document_sources\s*&gt;/ },
  { pattern: /<untrusted_document\s*>/, close: /<\/untrusted_document\s*>/ },
  { pattern: /&lt;untrusted_document\s*&gt;/, close: /&lt;\/untrusted_document\s*&gt;/ },
  {
    pattern: /<source\s+id="\d+"\s+file="[^"]*"\s+section="\d+"(?:\s+page="\d+")?\s*>/,
    close: /<\/source\s*>/,
  },
  {
    pattern: /&lt;source\s+id=(?:"|&quot;)\d+(?:"|&quot;)\s+file=(?:"|&quot;)[^&]*?(?:"|&quot;)\s+section=(?:"|&quot;)\d+(?:"|&quot;)(?:\s+page=(?:"|&quot;)\d+(?:"|&quot;))?\s*&gt;/,
    close: /&lt;\/source\s*&gt;/,
  },
];
const INTERNAL_CLOSE = /<\/(?:untrusted_document_sources|untrusted_document|source)\s*>|&lt;\/(?:untrusted_document_sources|untrusted_document|source)\s*&gt;/;
// A trailing fragment that could still grow into an internal tag.
const INTERNAL_PARTIAL = /(?:<|&lt;)\/?(?:u(?:n(?:t(?:r(?:u(?:s(?:t(?:e(?:d(?:_(?:d(?:o(?:c(?:u(?:m(?:e(?:n(?:t(?:_(?:s(?:o(?:u(?:r(?:c(?:e(?:s)?)?)?)?)?)?)?)?)?)?)?)?)?)?)?)?)?)?)?)?)?)?)?)?|s(?:o(?:u(?:r(?:c(?:e(?:\s[^>]*)?)?)?)?)?)?)?)$/;

export function createInternalMarkupFilter() {
  let buffer = '';
  let suppressClose = null;
  let inFence = false;
  let fenceMarker = null;
  let emitted = false;

  function process(final) {
    let out = '';
    for (;;) {
      if (suppressClose) {
        const match = buffer.match(suppressClose);
        if (!match) {
          if (final) buffer = '';
          else buffer = buffer.slice(-80); // keep a possible split close tag
          break;
        }
        buffer = buffer.slice(match.index + match[0].length);
        suppressClose = null;
        continue;
      }
      if (inFence) {
        const close = buffer.match(new RegExp(`(^|\\n)${fenceMarker}[^\\n]*(\\n|$)`));
        if (!close) {
          if (final) { out += buffer; buffer = ''; }
          else {
            const cut = buffer.lastIndexOf('\n');
            if (cut >= 0) { out += buffer.slice(0, cut + 1); buffer = buffer.slice(cut + 1); }
          }
          break;
        }
        const end = close.index + close[0].length;
        out += buffer.slice(0, end);
        buffer = buffer.slice(end);
        inFence = false;
        fenceMarker = null;
        continue;
      }
      // Earliest special token in the buffer.
      let best = null;
      const consider = (index, kind, extra) => {
        if (index >= 0 && (!best || index < best.index)) best = { index, kind, ...extra };
      };
      const fence = buffer.match(/(^|\n)(```|~~~)/);
      if (fence) consider(fence.index + fence[1].length, 'fence', { marker: fence[2] });
      for (const { pattern, close } of INTERNAL_OPEN) {
        const match = buffer.match(pattern);
        if (match) consider(match.index, 'open', { length: match[0].length, close });
      }
      const closeTag = buffer.match(INTERNAL_CLOSE);
      if (closeTag) consider(closeTag.index, 'close', { length: closeTag[0].length });
      const backtick = buffer.indexOf('`');
      if (backtick >= 0 && !(fence && backtick === fence.index + fence[1].length)) {
        consider(backtick, 'inline');
      }
      if (!best) {
        if (final) {
          out += buffer.replace(INTERNAL_PARTIAL, '');
          buffer = '';
        } else {
          const partial = buffer.match(INTERNAL_PARTIAL);
          const hold = partial ? partial[0].length : 0;
          out += buffer.slice(0, buffer.length - hold);
          buffer = buffer.slice(buffer.length - hold);
        }
        break;
      }
      out += buffer.slice(0, best.index);
      buffer = buffer.slice(best.index);
      if (best.kind === 'fence') {
        const lineEnd = buffer.indexOf('\n');
        if (lineEnd === -1 && !final) break; // wait for the full opening line
        const take = lineEnd === -1 ? buffer.length : lineEnd + 1;
        out += buffer.slice(0, take);
        buffer = buffer.slice(take);
        inFence = true;
        fenceMarker = best.marker;
      } else if (best.kind === 'inline') {
        const end = buffer.indexOf('`', 1);
        if (end === -1) {
          if (final) { out += buffer; buffer = ''; }
          break;
        }
        out += buffer.slice(0, end + 1);
        buffer = buffer.slice(end + 1);
      } else if (best.kind === 'open') {
        buffer = buffer.slice(best.length);
        suppressClose = best.close;
      } else {
        buffer = buffer.slice(best.length);
      }
    }
    return out;
  }

  const clean = (value) => {
    if (!emitted) value = value.replace(/^\s+/, '');
    if (value) emitted = true;
    return value;
  };
  return {
    push(text) {
      buffer += text || '';
      return clean(process(false));
    },
    flush() {
      return clean(process(true));
    },
  };
}

/** Remove echoed internal RAG delimiters from a complete answer. */
export function stripInternalRagMarkup(text) {
  const filter = createInternalMarkupFilter();
  return (filter.push(text || '') + filter.flush()).replace(/^\s*\n+/, '');
}

/** Remove citation markers that do not exist in the retrieved set. */
export function sanitizeAnswerCitations(answer, citations) {
  const valid = new Set((citations || []).map((c) => c.citation));
  return (answer || '').replace(/\[(\d+)\]/g, (match, n) =>
    valid.has(Number(n)) ? match : ''
  );
}

/**
 * Merge semantic and lexical (local) results for hybrid retrieval.
 * The two ranked lists are interleaved so a full semantic list can
 * never crowd exact lexical matches out of the retrieved set, and
 * duplicates (same document chunk found by both) keep the semantic
 * copy with its similarity score.
 */
export function mergeRetrievalResults(semantic, local, limit = MAX_RETRIEVED_CHUNKS) {
  const seen = new Set();
  const merged = [];
  const semanticList = semantic || [];
  const localList = local || [];
  for (let i = 0; i < Math.max(semanticList.length, localList.length); i += 1) {
    for (const chunk of [semanticList[i], localList[i]]) {
      if (!chunk) continue;
      const key = `${chunk.documentId}:${chunk.chunkIndex}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(chunk);
      if (merged.length >= limit) return merged;
    }
  }
  return merged;
}

/** Citation numbers actually referenced in an answer, in order. */
export function extractCitationNumbers(answer) {
  const numbers = [];
  for (const match of (answer || '').matchAll(/\[(\d+)\]/g)) {
    const number = Number(match[1]);
    if (!numbers.includes(number)) numbers.push(number);
  }
  return numbers;
}

/**
 * Validate an answer's citation markers against the retrieved set.
 * Returns which cited numbers exist, which were invented, and
 * whether every retrieved source was actually cited.
 */
export function validateAnswerCitations(answer, citations) {
  const valid = new Set((citations || []).map((c) => c.citation));
  const cited = extractCitationNumbers(answer);
  const invalid = cited.filter((n) => !valid.has(n));
  return {
    cited,
    invalid,
    uncited: [...valid].filter((n) => !cited.includes(n)),
    ok: invalid.length === 0,
  };
}
