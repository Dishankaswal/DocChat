import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getSession = vi.fn();
const refreshSession = vi.fn();

vi.mock('../src/supabaseClient.js', () => ({
  default: { auth: { getSession, refreshSession } },
}));

const { indexDocument } = await import(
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

describe('indexDocument', () => {
  it('never throws, so uploads are not blocked by indexing', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await expect(indexDocument(documents[0].id)).resolves.toMatchObject({
      indexed: false,
    });
  });
});
