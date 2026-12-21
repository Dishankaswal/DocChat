import { beforeEach, describe, expect, it, vi } from 'vitest';

const getUser = vi.fn();
const generateContentStream = vi.fn();
const embedContent = vi.fn();
const rpc = vi.fn();
const from = vi.fn();

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ auth: { getUser }, rpc, from }),
}));

vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    constructor() {
      this.models = { generateContentStream, embedContent };
    }
  },
}));

const { default: handler } = await import('../netlify/functions/gemini.mjs');

function request(body, headers = {}) {
  return new Request('https://example.netlify.app/.netlify/functions/gemini', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

const validBody = {
  contents: [{ role: 'user', parts: [{ text: 'Summarise this' }] }],
};

beforeEach(() => {
  vi.clearAllMocks();
  process.env.GEMINI_API_KEY = 'test-key';
  process.env.VITE_SUPABASE_URL = 'https://example.supabase.co';
  process.env.VITE_SUPABASE_KEY = 'test-publishable-key';
  getUser.mockResolvedValue({
    data: {
      user: { id: 'user-1', email_confirmed_at: '2026-01-01T00:00:00Z' },
    },
    error: null,
  });
  embedContent.mockImplementation(async ({ contents }) => ({
    embeddings: contents.map(() => ({ values: new Array(768).fill(0.01) })),
  }));
  rpc.mockResolvedValue({ data: [], error: null });
  generateContentStream.mockResolvedValue(
    (async function* () {
      yield { text: 'Hello ' };
      yield { text: 'world' };
    })()
  );
});

describe('Gemini Netlify function', () => {
  it('rejects non-POST requests', async () => {
    const response = await handler(
      new Request('https://example.netlify.app/.netlify/functions/gemini')
    );
    expect(response.status).toBe(405);
  });

  it('requires a bearer token', async () => {
    const response = await handler(request(validBody));
    expect(response.status).toBe(401);
    expect(generateContentStream).not.toHaveBeenCalled();
  });

  it('rejects unverified users', async () => {
    getUser.mockResolvedValue({
      data: { user: { id: 'user-1', email_confirmed_at: null } },
      error: null,
    });
    const response = await handler(
      request(validBody, { Authorization: 'Bearer token' })
    );
    expect(response.status).toBe(401);
  });

  it('rejects invalid contents before calling Gemini', async () => {
    const response = await handler(
      request({ contents: [] }, { Authorization: 'Bearer token' })
    );
    expect(response.status).toBe(400);
    expect(generateContentStream).not.toHaveBeenCalled();
  });

  it('streams Gemini output for a verified user', async () => {
    const response = await handler(
      request(validBody, { Authorization: 'Bearer token' })
    );
    expect(response.status).toBe(200);
    await expect(response.text()).resolves.toBe('Hello world');
    expect(generateContentStream).toHaveBeenCalledOnce();
  });
});


describe('retrieval actions', () => {
  const uuid = '123e4567-e89b-12d3-a456-426614174000';
  const auth = { Authorization: 'Bearer test-token' };

  it('rejects malformed retrieval requests', async () => {
    const response = await handler(
      request({ action: 'retrieve', query: '', documentIds: [] }, auth)
    );
    expect(response.status).toBe(400);
    expect(embedContent).not.toHaveBeenCalled();
  });

  it('returns ranked chunks from pgvector search', async () => {
    rpc.mockResolvedValue({
      data: [
        {
          document_id: uuid,
          file_name: 'lease.pdf',
          chunk_index: 0,
          content: 'Rent is $450 per week.',
          similarity: 0.91,
        },
      ],
      error: null,
    });
    const response = await handler(
      request(
        { action: 'retrieve', query: 'weekly rent', documentIds: [uuid] },
        auth
      )
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.fallback).toBe(false);
    expect(body.chunks[0]).toMatchObject({
      fileName: 'lease.pdf',
      similarity: 0.91,
    });
    expect(rpc).toHaveBeenCalledWith(
      'match_document_chunks',
      expect.objectContaining({ filter_document_ids: [uuid] })
    );
  });

  it('falls back gracefully before the pgvector migration is run', async () => {
    rpc.mockResolvedValue({
      data: null,
      error: { code: 'PGRST202', message: 'function not found' },
    });
    const response = await handler(
      request(
        { action: 'retrieve', query: 'weekly rent', documentIds: [uuid] },
        auth
      )
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      chunks: [],
      fallback: true,
      reason: 'rag_not_configured',
    });
  });

  it('indexes a document into document_chunks', async () => {
    const insert = vi.fn().mockResolvedValue({ error: null });
    const deleteEq = vi.fn().mockReturnThis();
    from.mockImplementation((table) => {
      if (table === 'file_uploads') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                single: async () => ({
                  data: {
                    id: uuid,
                    file_name: 'lease.pdf',
                    extracted_info: 'Rent is $450 per week. Bond is $1,800.',
                  },
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      return {
        delete: () => ({ eq: deleteEq }),
        insert,
      };
    });
    // delete().eq().eq() must resolve to { error: null }
    deleteEq.mockImplementation(() => {
      const chain = { eq: () => Promise.resolve({ error: null }) };
      return chain;
    });

    const response = await handler(
      request({ action: 'index-document', documentId: uuid }, auth)
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      indexed: true,
      chunks: 1,
    });
    expect(insert).toHaveBeenCalledWith([
      expect.objectContaining({
        user_id: 'user-1',
        document_id: uuid,
        chunk_index: 0,
      }),
    ]);
    expect(insert.mock.calls[0][0][0].embedding).toHaveLength(768);
  });
});
