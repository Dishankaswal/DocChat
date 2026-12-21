import {
  EMBEDDING_DIMENSIONS,
  isValidEmbedding,
} from '../../../shared/rag.mjs';

// Gemini embeddings on the free tier. 768 output dimensions match the
// pgvector column in supabase/migrations and keep stored vectors small
// enough for the 500 MB free database.
export const EMBEDDING_MODEL =
  process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001';

const BATCH_SIZE = 20;

/**
 * Embed texts with the Gemini API. `ai` is injected so tests can mock it.
 * taskType is RETRIEVAL_DOCUMENT when indexing and RETRIEVAL_QUERY when
 * searching, which improves match quality for asymmetric search.
 */
export async function embedTexts(ai, texts, { taskType, signal } = {}) {
  const embeddings = [];
  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    const batch = texts.slice(i, i + BATCH_SIZE);
    const response = await ai.models.embedContent({
      model: EMBEDDING_MODEL,
      contents: batch,
      config: {
        taskType,
        outputDimensionality: EMBEDDING_DIMENSIONS,
        abortSignal: signal,
      },
    });
    const values = (response?.embeddings || []).map(
      (embedding) => embedding?.values
    );
    if (
      values.length !== batch.length ||
      !values.every((value) => isValidEmbedding(value))
    ) {
      throw new Error('Embedding service returned unexpected vectors');
    }
    embeddings.push(...values);
  }
  return embeddings;
}

export async function embedQuery(ai, query, { signal } = {}) {
  const [embedding] = await embedTexts(ai, [query], {
    taskType: 'RETRIEVAL_QUERY',
    signal,
  });
  return embedding;
}
