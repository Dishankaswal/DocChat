import { fetchFunction } from './authHeaders';

async function callFunction(payload) {
  const response = await fetchFunction('/.netlify/functions/gemini', payload);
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

