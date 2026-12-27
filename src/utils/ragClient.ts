import { fetchFunction } from './authHeaders';
import { errorMessage } from './errorMessage';
import type { IndexDocumentResult } from '../types/api';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

async function callFunction(payload: unknown): Promise<IndexDocumentResult> {
  const response = await fetchFunction('/.netlify/functions/gemini', payload);
  const data: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = isRecord(data) && typeof data.error === 'string' && data.error
      ? data.error
      : undefined;
    throw new Error(message || `Request failed (${response.status})`);
  }
  return isRecord(data) ? (data as IndexDocumentResult) : { indexed: false };
}

/**
 * Ask the server to chunk + embed a document into pgvector.
 * Never throws: indexing is an enhancement, and chat falls back to
 * local retrieval when it is unavailable.
 */
export async function indexDocument(documentId: string): Promise<IndexDocumentResult> {
  try {
    return await callFunction({ action: 'index-document', documentId });
  } catch (error) {
    return {
      indexed: false,
      reason: 'request_failed',
      error: errorMessage(error),
      chunks: 0,
    };
  }
}
