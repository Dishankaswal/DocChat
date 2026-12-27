// Netlify function contracts. The server builds every prompt; the
// client sends only a question, selected document ids and short
// history. Unknown stream events fall through today and must keep
// doing so, so consumers narrow with a guard rather than assuming.
import type { Citation, MessageRole } from './domain';

export interface HistoryEntry {
  role: MessageRole;
  // Wire shape the server validation expects (turn.text).
  text: string;
}

export type GeminiRequest =
  | { action: 'chat'; question: string; documentIds: string[]; history: HistoryEntry[] }
  | { action: 'analyze-document'; fileName: string; mimeType: string; inlineData: string }
  | { action: 'index-document'; documentId: string }
  | { action: 'demo'; question: string; history: HistoryEntry[] };

export type GeminiStreamEvent =
  | { type: 'citations'; citations: Citation[]; mode?: string }
  | { type: 'delta'; text: string }
  | { type: 'done'; usage?: unknown }
  | { type: 'error'; error: string }
  // Unknown events fall through to consumers, which ignore types
  // they do not recognise; this keeps that behaviour typed.
  | { type: string; [key: string]: unknown };

export interface IndexDocumentResult {
  indexed: boolean;
  reason?: string;
  error?: string;
  chunks?: number;
  truncated?: boolean;
  indexedAt?: string;
  [key: string]: unknown;
}

export interface DeleteAccountRequest {
  confirm: 'DELETE';
  password: string;
  captchaToken?: string;
}

export interface DeleteAccountResponse {
  error?: string;
  [key: string]: unknown;
}
