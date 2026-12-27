// Declarations for embeddings.mjs. The backend stays JavaScript;
// keep these in sync with the implementation.
export const EMBEDDING_MODEL: string;
export interface EmbedContentRequest {
  model: string;
  contents: string[];
  config: {
    taskType?: string;
    outputDimensionality: number;
    abortSignal?: AbortSignal;
  };
}
export interface EmbeddingClient {
  models: {
    embedContent: (
      request: EmbedContentRequest
    ) => Promise<{ embeddings?: Array<{ values?: number[] }> }>;
  };
}
export function embedTexts(
  ai: EmbeddingClient,
  texts: string[],
  options?: { taskType?: string; signal?: AbortSignal }
): Promise<number[][]>;
export function embedQuery(
  ai: EmbeddingClient,
  query: string,
  options?: { signal?: AbortSignal }
): Promise<number[]>;
