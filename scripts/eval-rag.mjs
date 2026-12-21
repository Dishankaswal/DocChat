#!/usr/bin/env node
// Offline RAG evaluation: no API keys, no network, runs in CI.
// Usage: npm run eval:rag [-- --k=3] [-- --min-recall=0.8]
import { readFileSync } from 'node:fs';
import { retrieveLocally } from '../shared/rag.mjs';
import { evaluateCases } from '../shared/evalMetrics.mjs';

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => a.replace(/^--/, '').split('='))
);
const k = Number(args.k || 3);
const minRecall = Number(args['min-recall'] || 0.8);
const { documents, cases } = JSON.parse(
  readFileSync(new URL('../eval/cases.json', import.meta.url), 'utf8')
);

// Small chunks in the eval so sections rank against each other,
// closer to how a long real document behaves than one chunk per file.
const report = evaluateCases(
  cases,
  (question) =>
    retrieveLocally(question, documents, k, { maxChars: 220, overlap: 40 }),
  k
);

for (const r of report.results) {
  console.log(`${r.hit ? 'PASS' : 'FAIL'} rank=${r.rank ?? '-'} ${r.question}`);
}
console.log(
  `\nRecall@${k}: ${(report.recallAtK * 100).toFixed(0)}% (${report.hits}/${report.answerable} answerable)  MRR: ${report.mrr.toFixed(3)}`
);
console.log(
  `Unanswerable correctly empty: ${report.unanswerableCorrect}/${report.unanswerable}`
);
console.log(
  `Local retrieval latency: p50 ${report.latencyP50Ms.toFixed(2)} ms, p95 ${report.latencyP95Ms.toFixed(2)} ms (offline, this machine; not a production claim)`
);
if (report.recallAtK < minRecall) {
  console.error(`Below minimum recall ${(minRecall * 100).toFixed(0)}%`);
  process.exit(1);
}
