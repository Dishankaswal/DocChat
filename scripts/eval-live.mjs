#!/usr/bin/env node
// Authenticated production evaluation for the frozen benchmark in
// eval/production-benchmark.json. Preflight verifies manifest, corpus,
// cases and hashes before any request; a mismatch aborts the run.
// Env only: DOCCHAT_URL, DOCCHAT_TOKEN, DOCCHAT_DOCUMENT_IDS (exactly
// the 3 indexed corpus documents), DOCCHAT_DOCUMENT_LABELS as
// id:lease,id:policy,id:handbook. Tokens and document IDs are never
// saved. Requests carry a benchmark marker, so the account must also
// be on the server-side operator allowlist (BENCHMARK_OPERATOR_EMAILS
// and/or BENCHMARK_OPERATOR_USER_IDS in the Netlify environment).
// Local simulation is never a substitute for this run. The browser
// runner at /app/eval shares this case loop via shared/evalRunner.mjs
// and needs no manually copied credentials.
// Usage: npm run eval:live [-- --dry-run] [-- --out=path.json]
import { writeFileSync } from 'node:fs';
import { validateBenchmark } from '../shared/evalBenchmark.mjs';
import { runBenchmark } from '../shared/evalRunner.mjs';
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

const report = await runBenchmark({
  manifest,
  cases,
  documentIds: orderedIds,
  labelsById: labels,
  runner: 'cli',
  deployedRevision: process.env.COMMIT_REF || 'unknown',
  send: (payload, { signal } = {}) =>
    fetch(`${url}/.netlify/functions/gemini`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
      signal,
    }),
});
const outArg = process.argv.find((a) => a.startsWith('--out='));
const outPath =
  outArg?.slice('--out='.length) ||
  `docs/eval-production-results-v${manifest.version}-${report.date.slice(0, 10)}.json`;
writeFileSync(outPath, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ ...report, results: undefined, outPath }, null, 2));
