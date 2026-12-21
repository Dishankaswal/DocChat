import { afterEach, describe, expect, it, vi } from 'vitest';

const getSession = vi.fn();

vi.mock('../src/supabaseClient.js', () => ({
  default: { auth: { getSession } },
}));

const { generateGeminiStream } = await import('../src/utils/geminiClient.js');

afterEach(() => {
  vi.restoreAllMocks();
});

describe('generateGeminiStream', () => {
  it('throws when there is no signed-in session', async () => {
    getSession.mockResolvedValue({ data: { session: null }, error: null });
    await expect(generateGeminiStream([]).next()).rejects.toThrow(
      'Please sign in'
    );
  });

  it('sends the access token and yields streamed text', async () => {
    getSession.mockResolvedValue({
      data: { session: { access_token: 'token-123' } },
      error: null,
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response('streamed answer', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const chunks = [];
    for await (const chunk of generateGeminiStream([
      { role: 'user', parts: [{ text: 'hi' }] },
    ])) {
      chunks.push(chunk.text);
    }

    expect(chunks.join('')).toBe('streamed answer');
    expect(fetchMock).toHaveBeenCalledWith(
      '/.netlify/functions/gemini',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer token-123',
        }),
      })
    );
  });

  it('surfaces server error messages', async () => {
    getSession.mockResolvedValue({
      data: { session: { access_token: 'token-123' } },
      error: null,
    });
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ error: 'Too many AI requests' }, { status: 429 })
        )
    );
    await expect(generateGeminiStream([]).next()).rejects.toThrow(
      'Too many AI requests'
    );
  });
});
