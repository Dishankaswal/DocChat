import { describe, expect, it, vi } from 'vitest';
import { embedQuery, embedTexts } from '../netlify/functions/_lib/embeddings.mjs';
import {
  isRagNotConfigured,
  validateRagRequest,
} from '../netlify/functions/_lib/validation.mjs';

const vector = () => new Array(768).fill(0.01);

function mockAi() {
  return {
    models: {
      embedContent: vi.fn(async ({ contents }) => ({
        embeddings: contents.map(() => ({ values: vector() })),
      })),
    },
  };
}

describe('embedTexts', () => {
  it('embeds in batches with document task type and 768 dimensions', async () => {
    const ai = mockAi();
    const texts = Array.from({ length: 45 }, (_, i) => `chunk ${i}`);
    const embeddings = await embedTexts(ai, texts, {
      taskType: 'RETRIEVAL_DOCUMENT',
    });
    expect(embeddings).toHaveLength(45);
    expect(ai.models.embedContent).toHaveBeenCalledTimes(3);
    expect(ai.models.embedContent.mock.calls[0][0].config).toEqual({
      taskType: 'RETRIEVAL_DOCUMENT',
      outputDimensionality: 768,
    });
  });

  it('rejects malformed embedding responses', async () => {
    const ai = {
      models: {
        embedContent: vi.fn(async () => ({
          embeddings: [{ values: [0.1, 0.2] }],
        })),
      },
    };
    await expect(
      embedTexts(ai, ['hello'], { taskType: 'RETRIEVAL_QUERY' })
    ).rejects.toThrow('unexpected vectors');
  });

  it('embedQuery uses the query task type', async () => {
    const ai = mockAi();
    const embedding = await embedQuery(ai, 'weekly rent');
    expect(embedding).toHaveLength(768);
    expect(ai.models.embedContent.mock.calls[0][0].config.taskType).toBe(
      'RETRIEVAL_QUERY'
    );
  });
});

describe('validateRagRequest', () => {
  const uuid = '123e4567-e89b-12d3-a456-426614174000';

  it('accepts well-formed index and retrieve requests', () => {
    expect(
      validateRagRequest({ action: 'index-document', documentId: uuid })
    ).toBeNull();
    expect(
      validateRagRequest({
        action: 'retrieve',
        query: 'rent?',
        documentIds: [uuid],
        limit: 8,
      })
    ).toBeNull();
  });

  it('rejects malformed requests', () => {
    expect(validateRagRequest(null)).toBeTruthy();
    expect(
      validateRagRequest({ action: 'index-document', documentId: 'x' })
    ).toBeTruthy();
    expect(
      validateRagRequest({ action: 'retrieve', query: ' ', documentIds: [uuid] })
    ).toBeTruthy();
    expect(
      validateRagRequest({ action: 'retrieve', query: 'q', documentIds: [] })
    ).toBeTruthy();
    expect(
      validateRagRequest({
        action: 'retrieve',
        query: 'q',
        documentIds: [uuid],
        limit: 100,
      })
    ).toBeTruthy();
    expect(validateRagRequest({ action: 'delete-everything' })).toBeTruthy();
  });
});

describe('isRagNotConfigured', () => {
  it('detects missing table/function errors', () => {
    expect(isRagNotConfigured({ code: '42P01' })).toBe(true);
    expect(isRagNotConfigured({ code: 'PGRST202' })).toBe(true);
    // Message-only matches are not trusted: duplicate-key/RLS errors
    // also mention the table and must surface as real errors.
    expect(
      isRagNotConfigured({ message: 'relation "document_chunks" does not exist' })
    ).toBe(false);
    expect(isRagNotConfigured({ code: '23505', message: 'duplicate' })).toBe(false);
    expect(isRagNotConfigured(null)).toBe(false);
  });
});
