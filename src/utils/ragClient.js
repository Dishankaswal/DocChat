import supabase from '../supabaseClient';
import { retrieveLocally } from '../../shared/rag.mjs';

async function callFunction(payload) {
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();
  if (error || !session?.access_token) {
    throw new Error('Please sign in to continue.');
  }

  const response = await fetch('/.netlify/functions/gemini', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data;
}

/**
 * Ask the server to chunk + embed a document into pgvector.
 * Never throws: indexing is an enhancement, and chat falls back to
 * local retrieval when it is unavailable.
 */
export async function indexDocument(documentId) {
  try {
    return await callFunction({ action: 'index-document', documentId });
  } catch {
    return { indexed: false, reason: 'request_failed', chunks: 0 };
  }
}

/**
 * Retrieve cited source sections for a question.
 * Tries semantic (pgvector) search first; on any fallback signal it
 * ranks chunks locally in the browser so answers stay grounded and
 * cited even before the database migration has been run.
 * Returns { chunks, mode: 'semantic' | 'local' | 'none' }.
 */
export async function retrieveSources(query, documents) {
  if (!documents.length) return { chunks: [], mode: 'none' };

  try {
    const data = await callFunction({
      action: 'retrieve',
      query,
      documentIds: documents.map((document) => document.id),
    });
    if (!data.fallback && data.chunks?.length) {
      return { chunks: data.chunks, mode: 'semantic' };
    }
  } catch {
    // Fall through to local retrieval below.
  }

  const chunks = retrieveLocally(query, documents);
  return { chunks, mode: chunks.length ? 'local' : 'none' };
}
