import { beforeEach, describe, expect, it, vi } from 'vitest';

const getUser = vi.fn();
const generateContentStream = vi.fn();

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ auth: { getUser } }),
}));

vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    constructor() {
      this.models = { generateContentStream };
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
