// Interim declarations for shared/rag.mjs. The backend stays
// JavaScript in this migration programme; keep these in sync with
// the implementation (shared-module tests guard behaviour).
export const EMBEDDING_DIMENSIONS: number;
export const DEFAULT_CHUNK_CHARS: number;
export const DEFAULT_CHUNK_OVERLAP: number;
export const MAX_CHUNKS_PER_DOCUMENT: number;
export const MAX_RETRIEVED_CHUNKS: number;
export const MIN_SIMILARITY: number;

export interface ChunkOptions {
  maxChars?: number;
  overlap?: number;
  maxChunks?: number;
}

export interface TextChunk {
  index: number;
  content: string;
  charStart: number;
  charEnd: number;
  tokenEstimate: number;
  pageNumber: number | null;
}

export interface RetrievedChunk {
  documentId?: string | null;
  fileName?: string;
  file_name?: string;
  chunkIndex?: number;
  chunk_index?: number;
  pageNumber?: number | null;
  page_number?: number | null;
  content: string;
  similarity?: number | null;
  score?: number;
  citation?: number;
  [key: string]: unknown;
}

export interface LocalDocument {
  id: string;
  file_name: string;
  extracted_info: string;
}

export function estimateTokens(text: string | null | undefined): number;
export function chunkText(text: string | null | undefined, options?: ChunkOptions): TextChunk[];
export function chunkTextWithMeta(
  text: string | null | undefined,
  options?: ChunkOptions
): { chunks: TextChunk[]; truncated: boolean };
export function tokenize(text: string | null | undefined): string[];
export function expandQueryTerms(query: string | null | undefined): string[];
export function rankChunks<T extends RetrievedChunk>(
  query: string | null | undefined,
  chunks: T[],
  limit?: number
): Array<T & { score: number }>;
export function retrieveLocally(
  query: string | null | undefined,
  documents: LocalDocument[],
  limit?: number,
  chunkOptions?: ChunkOptions
): Array<RetrievedChunk & { score: number }>;
export function cosineSimilarity(a: unknown, b: unknown): number;
export function isValidEmbedding(values: unknown, dimensions?: number): boolean;
export function withCitations<T extends object>(chunks: T[]): Array<T & { citation: number }>;
export function formatCitationSource(chunk: {
  citation: number;
  fileName?: string;
  file_name?: string;
  chunkIndex?: number;
  chunk_index?: number;
  pageNumber?: number | null;
  page_number?: number | null;
}): string;
export function buildCitedContext<T extends RetrievedChunk>(
  chunks: T[]
): { cited: Array<T & { citation: number }>; context: string };
export function createInternalMarkupFilter(): {
  push: (text: string | null | undefined) => string;
  flush: () => string;
};
export function stripInternalRagMarkup(text: string | null | undefined): string;
export function sanitizeAnswerCitations(
  answer: string | null | undefined,
  citations: Array<{ citation: number }> | null | undefined
): string;
export function mergeRetrievalResults<T extends { documentId?: string | null; chunkIndex?: number }>(
  semantic: T[] | null | undefined,
  local: T[] | null | undefined,
  limit?: number
): T[];
export function extractCitationNumbers(answer: string | null | undefined): number[];
export function validateAnswerCitations(
  answer: string | null | undefined,
  citations: Array<{ citation: number }> | null | undefined
): { cited: number[]; invalid: number[]; uncited: number[]; ok: boolean };
