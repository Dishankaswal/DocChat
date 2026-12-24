#!/usr/bin/env node
// Manual live RAG eval (not CI): measures semantic-path answer
// citation validity and latency against the deployed function.
// Usage: DOCCHAT_URL=https://my-docchat.netlify.app DOCCHAT_TOKEN=... \
//   DOCCHAT_DOCUMENT_IDS=id1,id2 node scripts/eval-live.mjs eval/live-cases.json
// Cases file: [{ "question": "...", "expect": "substring" }]
import { readFileSync, writeFileSync } from 'node:fs';
const url = process.env.DOCCHAT_URL;
const token = process.env.DOCCHAT_TOKEN;
const documentIds = (process.env.DOCCHAT_DOCUMENT_IDS || '').split(',').filter(Boolean);
if (!url || !token || !documentIds.length) {
  console.error('Set DOCCHAT_URL, DOCCHAT_TOKEN and DOCCHAT_DOCUMENT_IDS');
  process.exit(2);
}
const cases = JSON.parse(readFileSync(process.argv[2] || 'eval/live-cases.json', 'utf8'));
const results = [];
for (const c of cases) {
  const started = Date.now();
  let firstTokenMs = null;
  const res = await fetch(`${url}/.netlify/functions/gemini`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ action: 'chat', question: c.question, documentIds, history: [] }),
  });
  const text = await res.text();
  let answer = ''; let citations = [];
  for (const line of text.split('\n').filter(Boolean)) {
    const event = JSON.parse(line);
    if (event.type === 'citations') citations = event.citations || [];
    if (event.type === 'delta') { firstTokenMs ??= Date.now() - started; answer += event.text; }
  }
  const cited = [...answer.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1]));
  const valid = cited.length > 0 && cited.every((n) => citations.some((x) => x.citation === n));
  results.push({ question: c.question, expectHit: !c.expect || answer.toLowerCase().includes(c.expect.toLowerCase()),
    validCitations: valid, firstTokenMs, totalMs: Date.now() - started });
}
const pct = (fn) => Math.round(100 * results.filter(fn).length / results.length);
const sorted = results.map((r) => r.totalMs).sort((a, b) => a - b);
const report = { date: new Date().toISOString(), cases: results.length,
  expectHitPercent: pct((r) => r.expectHit), validCitationPercent: pct((r) => r.validCitations),
  p50Ms: sorted[Math.floor(sorted.length / 2)], p95Ms: sorted[Math.floor(sorted.length * 0.95)], results };
writeFileSync('docs/live-eval-results.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
