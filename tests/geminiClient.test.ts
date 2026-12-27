import { afterEach, describe, expect, it, vi } from 'vitest';

const getSession = vi.fn();
const refreshSession = vi.fn();
vi.mock('../src/supabaseClient.ts', () => ({
  default: { auth: { getSession, refreshSession } },
}));
const { streamChat, analyzeDocument } = await import('../src/utils/geminiClient.ts');

afterEach(() => vi.restoreAllMocks());

function ndjson(events: unknown[]) {
  return new Response(events.map((e) => JSON.stringify(e)).join('\n') + '\n', {
    status: 200,
    headers: { 'Content-Type': 'application/x-ndjson' },
  });
}

describe('streamChat', () => {
  it('throws when there is no signed-in session', async () => {
    getSession.mockResolvedValue({ data: { session: null }, error: null });
    await expect(
      streamChat({ question: 'hi', documentIds: [], history: [] }).next()
    ).rejects.toThrow('session has expired');
  });

  it('sends question + document ids (never contents) and yields events', async () => {
    getSession.mockResolvedValue({
      data: { session: { access_token: 'token-123' } },
      error: null,
    });
    const fetchMock = vi.fn().mockResolvedValue(ndjson([
      { type: 'citations', citations: [{ citation: 1 }], mode: 'semantic' },
      { type: 'delta', text: 'Hello ' },
      { type: 'delta', text: 'world [1]' },
      { type: 'done', usage: null },
    ]));
    vi.stubGlobal('fetch', fetchMock);
    const events: import('../src/types/api.ts').GeminiStreamEvent[] = [];
    for await (const event of streamChat({
      question: 'hi', documentIds: [], history: [],
    })) events.push(event);
    expect(events.filter((e) => e.type === 'delta').map((e) => ('text' in e ? e.text : '')).join(''))
      .toBe('Hello world [1]');
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toMatchObject({ action: 'chat', question: 'hi' });
    expect(body.contents).toBeUndefined();
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer token-123');
  });

  it('passes an AbortSignal through for the Stop button', async () => {
    getSession.mockResolvedValue({
      data: { session: { access_token: 'token-123' } },
      error: null,
    });
    const fetchMock = vi.fn().mockResolvedValue(ndjson([{ type: 'done' }]));
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();
    for await (const event of streamChat(
      { question: 'hi', documentIds: [], history: [] },
      { signal: controller.signal }
    )) { void event; }
    expect(fetchMock.mock.calls[0][1].signal).toBe(controller.signal);
  });

  it('surfaces server and stream error messages', async () => {
    getSession.mockResolvedValue({
      data: { session: { access_token: 'token-123' } },
      error: null,
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      Response.json({ error: 'Daily AI limit reached' }, { status: 429 })
    ));
    await expect(
      streamChat({ question: 'hi', documentIds: [], history: [] }).next()
    ).rejects.toThrow('Daily AI limit');

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ndjson([
      { type: 'citations', citations: [] },
      { type: 'error', error: 'The AI request failed. Please retry.' },
    ])));
    const drain = async () => {
      for await (const event of streamChat({ question: 'hi', documentIds: [], history: [] })) { void event; }
    };
    await expect(drain()).rejects.toThrow('Please retry');
  });

  it('analyzeDocument collects streamed extraction text', async () => {
    getSession.mockResolvedValue({
      data: { session: { access_token: 'token-123' } },
      error: null,
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(ndjson([
      { type: 'citations', citations: [] },
      { type: 'delta', text: 'Summary' },
      { type: 'done' },
    ])));
    await expect(analyzeDocument({
      fileName: 'a.txt', mimeType: 'text/plain', inlineData: 'aGVsbG8=',
    })).resolves.toBe('Summary');
  });
});

describe('session refresh', () => {
  it('refreshes once and retries after a 401', async () => {
    getSession.mockResolvedValue({ data: { session: { access_token: 'stale' } }, error: null });
    refreshSession.mockResolvedValue({ data: { session: { access_token: 'fresh' } }, error: null });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ error: 'expired', code: 'session_expired' }, { status: 401 }))
      .mockResolvedValueOnce(ndjson([{ type: 'citations', citations: [] }, { type: 'delta', text: 'ok' }, { type: 'done' }]));
    vi.stubGlobal('fetch', fetchMock);
    const events: import('../src/types/api.ts').GeminiStreamEvent[] = [];
    for await (const e of streamChat({ question: 'hi', documentIds: [], history: [] })) events.push(e);
    expect(refreshSession).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe('Bearer fresh');
    expect(events.some((e) => e.type === 'delta')).toBe(true);
  });
});
