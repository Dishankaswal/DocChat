import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getSession = vi.fn();
const refreshSession = vi.fn();

vi.mock('../src/supabaseClient.js', () => ({
  default: { auth: { getSession, refreshSession } },
}));

const { indexDocument, retrieveSources } = await import(
  '../src/utils/ragClient.js'
);

const documents = [
  {
    id: '123e4567-e89b-12d3-a456-426614174000',
    file_name: 'lease.pdf',
    extracted_info: 'The weekly rent is $450. Bond is four weeks rent.',
  },
];

beforeEach(() => {
  getSession.mockResolvedValue({
    data: { session: { access_token: 'token-123' } },
    error: null,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('retrieveSources', () => {
  it('uses semantic results when pgvector search succeeds', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        Response.json({
          fallback: false,
          chunks: [
            {
              documentId: documents[0].id,
              fileName: 'lease.pdf',
              chunkIndex: 0,
              content: 'Rent is $450.',
              similarity: 0.9,
            },
          ],
        })
      )
    );
    const result = await retrieveSources('weekly rent', documents);
    expect(result.mode).toBe('semantic');
    expect(result.chunks[0].similarity).toBe(0.9);
  });

  it('merges local results for unindexed documents in a mixed selection', async () => {
    const docs = [
      documents[0],
      { id: '223e4567-e89b-12d3-a456-426614174000', file_name: 'policy.txt', extracted_info: 'Annual leave is 20 days per year.' },
    ];
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
      fallback: false,
      indexedDocumentIds: [documents[0].id],
      unindexedDocumentIds: [docs[1].id],
      chunks: [{ documentId: documents[0].id, fileName: 'lease.pdf', chunkIndex: 0, content: 'Rent is $450.', similarity: 0.9 }],
    })));
    const result = await retrieveSources('annual leave rent', docs);
    expect(result.mode).toBe('mixed');
    expect(result.chunks.map((c) => c.fileName)).toContain('policy.txt');
    expect(result.chunks.map((c) => c.fileName)).toContain('lease.pdf');
  });

  it('falls back to local ranking before the migration is run', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        Response.json({ fallback: true, reason: 'rag_not_configured', chunks: [] })
      )
    );
    const result = await retrieveSources('weekly rent', documents);
    expect(result.mode).toBe('local');
    expect(result.chunks[0].fileName).toBe('lease.pdf');
  });

  it('falls back locally when the request itself fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const result = await retrieveSources('weekly rent', documents);
    expect(result.mode).toBe('local');
  });

  it('returns none with no documents selected', async () => {
    await expect(retrieveSources('rent', [])).resolves.toEqual({
      chunks: [],
      mode: 'none',
    });
  });
});

describe('indexDocument', () => {
  it('never throws, so uploads are not blocked by indexing', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await expect(indexDocument(documents[0].id)).resolves.toMatchObject({
      indexed: false,
    });
  });
});
