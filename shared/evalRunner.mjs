// Shared streaming runner for the frozen production benchmark. The
// CLI (scripts/eval-live.mjs) and the authenticated browser page both
// call this so payload shape, scoring and latency definitions cannot
// drift between them. Credentials never enter this module: callers
// supply a `send(payload, { signal })` function that attaches whatever
// authentication its environment uses and returns a fetch Response.
import { scoreCase, summariseScores } from './evalBenchmark.mjs';

const UUID_PATTERN =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const JWT_PATTERN = /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g;
const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const BEARER_PATTERN = /bearer\s+\S+/gi;

/**
 * Error text is the only free-form string in a report, so strip
 * anything identifier-shaped before it can be exported.
 */
export function sanitiseErrorMessage(message) {
  if (!message) return null;
  const cleaned = String(message)
    .replace(JWT_PATTERN, '[redacted]')
    .replace(BEARER_PATTERN, 'Bearer [redacted]')
    .replace(UUID_PATTERN, '[redacted]')
    .replace(EMAIL_PATTERN, '[redacted]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
  return cleaned || null;
}

function percentile(values, p) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
}

/**
 * Latency summary over successful responses only. Failed requests
 * (non-2xx, stream error event, transport failure, abort) never
 * contribute a sample, and the sample count is always reported so a
 * percentile built on few responses cannot masquerade as a full run.
 */
export function latencySummary(results) {
  const successful = results.filter((r) => r.successful);
  const ttft = successful.map((r) => r.ttftMs).filter(Number.isFinite);
  const full = successful.map((r) => r.totalMs).filter(Number.isFinite);
  return {
    ttft: {
      sampleCount: ttft.length,
      p50: percentile(ttft, 0.5),
      p95: percentile(ttft, 0.95),
    },
    fullResponse: {
      sampleCount: full.length,
      p50: percentile(full, 0.5),
      p95: percentile(full, 0.95),
    },
  };
}

async function readStream(response, started, now) {
  let ttftMs = null;
  let answer = '';
  let citations = [];
  let streamError = null;
  const reader = response.body?.getReader?.();
  if (!reader) {
    // Non-streaming body (for example a JSON error): read it whole so
    // the server error message can be recorded, sanitised.
    const text = typeof response.text === 'function' ? await response.text() : '';
    for (const line of text.split('\n').filter(Boolean)) {
      try {
        const event = JSON.parse(line);
        if (event.type === 'error') streamError = event.error || event.message;
        else if (event.error) streamError = event.error;
        if (event.type === 'citations') citations = event.citations || [];
        if (event.type === 'delta') {
          ttftMs ??= Math.round(now() - started);
          answer += event.text || '';
        }
      } catch {
        // Not JSON; ignore rather than exporting raw body text.
      }
    }
    return { ttftMs, answer, citations, streamError };
  }
  const decoder = new TextDecoder();
  let buffer = '';
  const consume = (line) => {
    if (!line.trim()) return;
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      return;
    }
    if (event.type === 'citations') citations = event.citations || [];
    if (event.type === 'delta') {
      ttftMs ??= Math.round(now() - started);
      answer += event.text || '';
    }
    if (event.type === 'error') {
      streamError = event.error || event.message || 'stream error';
    } else if (event.error && response.status >= 400) {
      streamError = event.error;
    }
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) consume(line);
  }
  buffer += decoder.decode();
  consume(buffer);
  return { ttftMs, answer, citations, streamError };
}

/**
 * Run every case sequentially with empty history and the frozen
 * document selection/order. `labelsById` maps document IDs to corpus
 * labels in memory only; IDs never appear in the returned report.
 * Aborting stops before the next case and marks the report partial;
 * a case interrupted mid-stream is recorded as a failed request.
 */
export async function runBenchmark({
  manifest,
  cases,
  documentIds,
  labelsById,
  send,
  signal,
  onProgress,
  now = () => performance.now(),
  runner = 'cli',
  deployedRevision = 'unknown',
  date = new Date().toISOString(),
}) {
  const results = [];
  const scores = [];
  let aborted = false;
  for (const testCase of cases) {
    if (signal?.aborted) {
      aborted = true;
      break;
    }
    const started = now();
    let status = 0;
    let error = null;
    let ttftMs = null;
    let answer = '';
    let citations = [];
    let successful = false;
    try {
      const response = await send(
        {
          action: 'chat',
          question: testCase.question,
          documentIds,
          history: [],
          benchmark: { version: manifest.version },
        },
        { signal }
      );
      status = response.status;
      const streamed = await readStream(response, started, now);
      ttftMs = streamed.ttftMs;
      answer = streamed.answer;
      citations = streamed.citations;
      error = streamed.streamError;
      successful =
        status >= 200 && status < 300 && !streamed.streamError;
      if (!successful && !error) error = `Request failed (${status})`;
    } catch (caught) {
      error =
        signal?.aborted || caught?.name === 'AbortError'
          ? 'Request stopped.'
          : caught?.message || 'Request failed';
      if (signal?.aborted || caught?.name === 'AbortError') aborted = true;
    }
    const score = scoreCase(testCase, { answer, citations });
    scores.push(score);
    const retrievedLabels = citations.map(
      (c) => labelsById[c.documentId || c.document_id || c.fileId] || null
    );
    results.push({
      id: testCase.id,
      kind: testCase.kind,
      expectedDocument: testCase.expectedDocument,
      status,
      error: sanitiseErrorMessage(error),
      ...score,
      retrievalLabelHit:
        testCase.kind === 'answerable'
          ? retrievedLabels.includes(testCase.expectedDocument)
          : null,
      citationCount: citations.length,
      ttftMs,
      totalMs: Math.round(now() - started),
      successful,
    });
    onProgress?.({
      completed: results.length,
      total: cases.length,
      caseId: testCase.id,
    });
    if (aborted) break;
  }
  const completedCases = cases.slice(0, results.length);
  const report = {
    benchmark: manifest.benchmark,
    benchmarkVersion: manifest.version,
    date,
    environment: 'authenticated production',
    runner,
    deployedRevision,
    parameters: manifest.parameters,
    documentCount: documentIds.length,
    cases: cases.length,
    completedCases: results.length,
    partial: results.length !== cases.length,
    metrics: summariseScores(completedCases, scores),
    failedRequests: results.filter((r) => !r.successful).length,
    latencyMs: latencySummary(results),
    limitations: [
      'Latency percentiles cover successful responses only; sample counts are reported with each percentile.',
      'retrievalLabelHit is a citation-label hit, not Recall@k over retrieved chunks.',
      'Benchmark parameters record the frozen defaults; a server-side model environment override is not client-verifiable.',
      ...(results.length !== cases.length
        ? ['Partial run: metrics cover completed cases only and are not comparable with a full run.']
        : []),
    ],
    privacy:
      'No credentials, tokens, account identifiers or document IDs are recorded in this report.',
    results: results.map(({ successful, ...rest }) => {
      void successful;
      return rest;
    }),
  };
  return report;
}
