#!/usr/bin/env node
// Authenticated production evaluation for the frozen benchmark in
// eval/production-benchmark.json. Preflight verifies manifest, corpus,
// cases and hashes before any request; a mismatch aborts the run.
// Env only: DOCCHAT_URL, DOCCHAT_TOKEN, DOCCHAT_DOCUMENT_IDS (exactly
// the 3 indexed corpus documents), DOCCHAT_DOCUMENT_LABELS as
// id:lease,id:policy,id:handbook. Tokens and document IDs are never
// saved. Local simulation is never a substitute for this run.
// Usage: npm run eval:live [-- --dry-run] [-- --out=path.json]
import { writeFileSync } from 'node:fs';
import {
  scoreCase,
  summariseScores,
  validateBenchmark,
} from '../shared/evalBenchmark.mjs';
import { loadBenchmark } from './eval-verify.mjs';

const benchmark = loadBenchmark();
const errors = validateBenchmark(benchmark);
if (errors.length) {
  console.error('Benchmark mismatch, evaluation must not run:');
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}
const { manifest, cases } = benchmark;
if (process.argv.includes('--dry-run')) {
  console.log(
    JSON.stringify(
      {
        ok: true,
        benchmark: manifest.benchmark,
        version: manifest.version,
        cases: cases.length,
      },
      null,
      2
    )
  );
  process.exit(0);
}

const url = (process.env.DOCCHAT_URL || '').replace(/\/$/, '');
const token = process.env.DOCCHAT_TOKEN;
const documentIds = (process.env.DOCCHAT_DOCUMENT_IDS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const labels = Object.fromEntries(
  (process.env.DOCCHAT_DOCUMENT_LABELS || '')
    .split(',')
    .filter(Boolean)
    .map((p) => {
      const i = p.lastIndexOf(':');
      return [p.slice(0, i), p.slice(i + 1)];
    })
);
const expectedLabels = manifest.corpus.documents.map((d) => d.label);
const mappedLabels = documentIds.map((id) => labels[id]);
if (
  !url ||
  !token ||
  documentIds.length !== expectedLabels.length ||
  [...mappedLabels].sort().join(',') !== [...expectedLabels].sort().join(',')
) {
  console.error(
    `Blocked: set DOCCHAT_URL, DOCCHAT_TOKEN, DOCCHAT_DOCUMENT_IDS (exactly ${expectedLabels.length} indexed corpus IDs) and DOCCHAT_DOCUMENT_LABELS mapping them to ${expectedLabels.join(', ')}. Confirm every corpus document is indexed before running.`
  );
  process.exit(2);
}
// Selection order is frozen: lease, policy, handbook.
const orderedIds = expectedLabels.map(
  (label) => documentIds[mappedLabels.indexOf(label)]
);

const percentile = (values, p) => {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  return sorted.length
    ? sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)]
    : null;
};

const results = [];
const scores = [];
for (const testCase of cases) {
  const started = performance.now();
  let ttftMs = null;
  let answer = '';
  let citations = [];
  let status = 0;
  let error = null;
  try {
    const res = await fetch(`${url}/.netlify/functions/gemini`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        action: 'chat',
        question: testCase.question,
        documentIds: orderedIds,
        history: [],
      }),
    });
    status = res.status;
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines.filter(Boolean)) {
        const event = JSON.parse(line);
        if (event.type === 'citations') citations = event.citations || [];
        if (event.type === 'delta') {
          ttftMs ??= Math.round(performance.now() - started);
          answer += event.text || '';
        }
        if (event.type === 'error') error = event.message || 'stream error';
      }
    }
  } catch (e) {
    error = e.message;
  }
  const score = scoreCase(testCase, { answer, citations });
  scores.push(score);
  const retrievedLabels = citations.map(
    (c) => labels[c.documentId || c.document_id || c.fileId] || null
  );
  results.push({
    id: testCase.id,
    kind: testCase.kind,
    expectedDocument: testCase.expectedDocument,
    status,
    error,
    ...score,
    retrievalLabelHit:
      testCase.kind === 'answerable'
        ? retrievedLabels.includes(testCase.expectedDocument)
        : null,
    citationCount: citations.length,
    ttftMs,
    totalMs: Math.round(performance.now() - started),
  });
}

const report = {
  benchmark: manifest.benchmark,
  benchmarkVersion: manifest.version,
  date: new Date().toISOString(),
  environment: 'authenticated production',
  parameters: manifest.parameters,
  documentCount: orderedIds.length,
  cases: cases.length,
  metrics: summariseScores(cases, scores),
  latencyMs: {
    ttft: {
      p50: percentile(results.map((r) => r.ttftMs), 0.5),
      p95: percentile(results.map((r) => r.ttftMs), 0.95),
    },
    fullResponse: {
      p50: percentile(results.map((r) => r.totalMs), 0.5),
      p95: percentile(results.map((r) => r.totalMs), 0.95),
    },
  },
  privacy:
    'No credentials, tokens, account identifiers or document IDs are recorded in this report.',
  results,
};
const outArg = process.argv.find((a) => a.startsWith('--out='));
const outPath =
  outArg?.slice('--out='.length) ||
  `docs/eval-production-results-v${manifest.version}-${report.date.slice(0, 10)}.json`;
writeFileSync(outPath, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ ...report, results: undefined, outPath }, null, 2));
