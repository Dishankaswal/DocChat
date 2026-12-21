import { fetchFunction } from './authHeaders';

/**
 * POST to the Netlify function and yield NDJSON events:
 * { type: 'citations', citations, mode }, { type: 'delta', text },
 * { type: 'done', usage }, { type: 'error', error }.
 * The server builds every prompt; the client only sends a question,
 * selected document ids and short history. Pass an AbortSignal to
 * support a Stop button.
 */
export async function* streamFunctionEvents(payload, { signal } = {}) {
  const response = await fetchFunction('/.netlify/functions/gemini', payload, { signal });
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error || `AI request failed (${response.status})`);
  }
  if (!response.body) throw new Error('No response received from AI.');

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (!line.trim()) continue;
        const event = JSON.parse(line);
        if (event.type === 'error') throw new Error(event.error);
        yield event;
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      const event = JSON.parse(buffer);
      if (event.type === 'error') throw new Error(event.error);
      yield event;
    }
  } finally {
    // Stop/Cancel must tear the connection down immediately rather
    // than leaving the function streaming into a dead reader.
    if (signal?.aborted) {
      try { await reader.cancel(); } catch { /* already closed */ }
    }
    reader.releaseLock();
  }
}

/** Chat with selected documents; yields citations then text deltas. */
export function streamChat({ question, documentIds, history }, options) {
  return streamFunctionEvents(
    { action: 'chat', question, documentIds, history },
    options
  );
}

/** Server-built document extraction; yields text deltas. */
export async function analyzeDocument(payload, { signal } = {}) {
  let text = '';
  for await (const event of streamFunctionEvents(
    { action: 'analyze-document', ...payload },
    { signal }
  )) {
    if (event.type === 'delta') text += event.text;
  }
  return text;
}
