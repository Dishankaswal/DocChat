import supabase from '../supabaseClient';
import { mergeRetrievalResults, retrieveLocally } from '../../shared/rag.mjs';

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
  } catch (error) {
    return {
      indexed: false,
      reason: 'request_failed',
      error: error.message,
      chunks: 0,
    };
  }
}

/**
 * Retrieve cited source sections for a question. Semantic results are
 * merged with local ranking for any selected document that has no
 * stored chunks yet, so a mixed selection never silently drops the
 * unindexed documents. Returns { chunks, mode } where mode is
 * 'semantic' | 'mixed' | 'local' | 'none'.
 */
export async function retrieveSources(query, documents) {
  if (!documents.length) return { chunks: [], mode: 'none' };
  try {
    const data = await callFunction({
      action: 'retrieve',
      query,
      documentIds: documents.map((document) => document.id),
    });
    if (!data.fallback) {
      const unindexed = documents.filter((doc) =>
        (data.unindexedDocumentIds || []).includes(doc.id)
      );
      const local = unindexed.length ? retrieveLocally(query, unindexed) : [];
      const chunks = mergeRetrievalResults(data.chunks || [], local);
      const mode = local.length && data.chunks?.length
        ? 'mixed'
        : local.length
          ? 'local'
          : chunks.length
            ? 'semantic'
            : 'none';
      return { chunks, mode };
    }
  } catch {
    // Fall through to local retrieval below.
  }
  const chunks = retrieveLocally(query, documents);
  return { chunks, mode: chunks.length ? 'local' : 'none' };
}
