// Domain contracts shared across the frontend. These describe the
// shapes the UI already exchanges; runtime validation stays at the
// existing boundaries (sanitizeCitations, validateUsername, ...).

export type MessageRole = 'user' | 'assistant';
export type MessageStatus =
  | 'pending'
  | 'streaming'
  | 'complete'
  | 'stopped'
  | 'interrupted';

export interface RetrievalInfo {
  mode: string | null;
  count: number;
}

export interface Citation {
  citation: number;
  documentId: string | null;
  fileName: string;
  chunkIndex: number;
  pageNumber?: number;
  content: string;
  truncated?: boolean;
  similarity: number | null;
}

export interface ChatMessage {
  id?: string;
  role: MessageRole;
  content: string;
  citations?: Citation[];
  status?: MessageStatus;
  retrieval?: RetrievalInfo;
}

export type IngestionStatus = 'uploading' | 'processing' | 'ready' | 'failed';
export type ExtractionMethod = 'verbatim' | 'ai';

/** Row shape returned by the file-list query (never document text). */
export interface DocumentFile {
  id: string;
  file_name: string;
  file_type: string;
  file_size: number;
  token_estimate: number | null;
  indexed_at: string | null;
  index_truncated: boolean;
  chunk_count: number;
  storage_path: string | null;
  page_count: number | null;
  ingestion_status: IngestionStatus;
  ingestion_error: string | null;
  extraction_method: ExtractionMethod | null;
  created_at: string | null;
}

export interface ChatSummary {
  id: string;
  title: string;
  updated_at: string | null;
}

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

/** Supabase user_metadata keys DocChat reads or writes. */
export interface UserMetadata {
  first_name?: unknown;
  last_name?: unknown;
  full_name?: unknown;
  name?: unknown;
  username?: unknown;
}

export interface DisplayUser {
  email?: string | null;
  user_metadata?: UserMetadata | null;
  metadata?: UserMetadata | null;
}
