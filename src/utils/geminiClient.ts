import { fetchFunction } from './authHeaders';
import type { GeminiRequest, GeminiStreamEvent, HistoryEntry } from '../types/api';
import type { Citation } from '../types/domain';

export interface StreamOptions {
  signal?: AbortSignal;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

// Narrow one parsed NDJSON line. Known event shapes are checked
// field by field; unknown types pass through untouched, exactly as
// before, so a newer server event never breaks an older client.
function toStreamEvent(value: unknown): GeminiStreamEvent {
  if (!isRecord(value) || typeof value.type !== 'string') {
    return { type: '' };
  }
  if (value.type === 'error') {
    throw new Error(
      typeof value.error === 'string' || value.error == null
        ? (value.error as string | undefined)
        : String(value.error)
    );
  }
  if (value.type === 'delta' && typeof value.text === 'string') {
    return { type: 'delta', text: value.text };
  }
  if (value.type === 'citations' && Array.isArray(value.citations)) {
    return {
      type: 'citations',
      // Array shape checked above; entries are sanitised by consumers
      // (sanitizeCitations) before persistence, as before.
      citations: value.citations as Citation[],
      ...(typeof value.mode === 'string' ? { mode: value.mode } : {}),
    };
  }
  if (value.type === 'done') {
    return { type: 'done', usage: value.usage };
  }
  return value as { type: string; [key: string]: unknown };
}

function errorFromBody(value: unknown): string | undefined {
  return isRecord(value) && typeof value.error === 'string' && value.error
    ? value.error
    : undefined;
}

/**
 * POST to the Netlify function and yield NDJSON events:
 * { type: 'citations', citations, mode }, { type: 'delta', text },
 * { type: 'done', usage }, { type: 'error', error }.
 * The server builds every prompt; the client only sends a question,
 * selected document ids and short history. Pass an AbortSignal to
 * support a Stop button.
 */
export async function* streamFunctionEvents(
  payload: GeminiRequest,
  { signal }: StreamOptions = {}
): AsyncGenerator<GeminiStreamEvent> {
  const response = await fetchFunction('/.netlify/functions/gemini', payload, { signal });
  if (!response.ok) {
    const errorData: unknown = await response.json().catch(() => ({}));
    throw new Error(errorFromBody(errorData) || `AI request failed (${response.status})`);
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
        yield toStreamEvent(JSON.parse(line) as unknown);
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      yield toStreamEvent(JSON.parse(buffer) as unknown);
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

export interface StreamChatInput {
  question: string;
  documentIds: string[];
  history: HistoryEntry[];
}

/** Chat with selected documents; yields citations then text deltas. */
export function streamChat(
  { question, documentIds, history }: StreamChatInput,
  options?: StreamOptions
): AsyncGenerator<GeminiStreamEvent> {
  return streamFunctionEvents(
    { action: 'chat', question, documentIds, history },
    options
  );
}

export interface AnalyzeDocumentInput {
  fileName: string;
  mimeType: string;
  inlineData: string;
}

/** Server-built document extraction; yields text deltas. */
export async function analyzeDocument(
  payload: AnalyzeDocumentInput,
  { signal }: StreamOptions = {}
): Promise<string> {
  let text = '';
  for await (const event of streamFunctionEvents(
    { action: 'analyze-document', ...payload },
    { signal }
  )) {
    if (event.type === 'delta' && 'text' in event && typeof event.text === 'string') {
      text += event.text;
    }
  }
  return text;
}
